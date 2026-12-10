import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServerClient } from '@/server/auth/supabase';
import { getEnv } from '@/server/env';

/**
 * Where the password reset email lands (Q91). The link carries either a `code` (the default flow, same
 * browser) or a `token_hash` (a custom email template, any device). Either one signs the person in, and
 * they choose a new password next.
 */
export async function GET(request: NextRequest) {
  const base = getEnv().APP_BASE_URL;
  const params = request.nextUrl.searchParams;
  const code = params.get('code');
  const tokenHash = params.get('token_hash');
  const supabase = await createSupabaseServerClient();

  const { error } = code
    ? await supabase.auth.exchangeCodeForSession(code)
    : tokenHash && params.get('type') === 'recovery'
      ? await supabase.auth.verifyOtp({ type: 'recovery', token_hash: tokenHash })
      : { error: new Error('no code') };

  if (error) return NextResponse.redirect(`${base}/forgot-password?failed=1`);
  return NextResponse.redirect(`${base}/account/password?link=1`);
}
