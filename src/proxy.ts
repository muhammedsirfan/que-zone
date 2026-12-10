import { createServerClient } from '@supabase/ssr';
import { randomUUID } from 'node:crypto';
import { NextResponse, type NextRequest } from 'next/server';
import { authCookieOptions } from '@/server/auth/cookie-options';
import { getEnv } from '@/server/env';
import { RateLimitError } from '@/server/lib/errors';
import { contentSecurityPolicy } from '@/server/security/csp';
import { hit, ipKey } from '@/server/services/ratelimit';
import { STRINGS } from '@/shared/strings/en';

/** A page cannot answer 429 itself, so the status page limit is applied here (PLAN D18). */
async function tooManyScans(request: NextRequest): Promise<NextResponse | null> {
  try {
    await hit(`t:${ipKey(request.headers)}`, { max: getEnv().STATUS_PAGE_LIMIT, windowSec: 60 });
    return null;
  } catch (error) {
    if (!(error instanceof RateLimitError)) throw error;
    const { busyTitle, busyBody } = STRINGS.publicStatus;
    return new NextResponse(
      `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${busyTitle}</title><body style="font-family:system-ui;padding:2rem"><h1>${busyTitle}</h1><p>${busyBody}</p>`,
      { status: 429, headers: { 'content-type': 'text/html; charset=utf-8', 'retry-after': '60' } },
    );
  }
}

/**
 * Refreshes the auth session cookie, limits tag scans and sets the content security policy. Access
 * control happens in the pages and services, not here.
 */
export async function proxy(request: NextRequest) {
  // Ending a web call is never refused here: a refused end leaves the call open, and it is later charged at the
  // 10-minute cap. The route still needs the right token and call id.
  const { pathname } = request.nextUrl;
  if (pathname.startsWith('/t/') && !(request.method === 'POST' && pathname.endsWith('/call/end'))) {
    const refused = await tooManyScans(request);
    if (refused) return refused;
  }
  const env = getEnv();
  const policy = contentSecurityPolicy({
    nonce: Buffer.from(randomUUID()).toString('base64'),
    supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
    dev: process.env.NODE_ENV === 'development',
  });
  // Next reads the nonce from the request and puts it on its scripts.
  request.headers.set('content-security-policy', policy);
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    env.NEXT_PUBLIC_SUPABASE_URL,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookieOptions: authCookieOptions,
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list, headers) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
          for (const [key, value] of Object.entries(headers ?? {})) response.headers.set(key, value);
        },
      },
    },
  );
  await supabase.auth.getUser();
  response.headers.set('content-security-policy', policy);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icons/|sw.js|manifest.webmanifest|offline.html).*)'],
};
