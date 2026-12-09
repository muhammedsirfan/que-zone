import 'server-only';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import { makePlatformContext, PLATFORM_ADMIN_FLAG, type PlatformContext } from '@/server/services/tenancy';
import { createSupabaseServerClient } from './supabase';

/** True when a login carries the platform-owner flag (written only with the secret key). */
export const isPlatformUser = (user: { app_metadata?: Record<string, unknown> } | null | undefined) =>
  user?.app_metadata?.[PLATFORM_ADMIN_FLAG] === true;

const resolve = cache(async () => {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return user && isPlatformUser(user)
    ? { context: makePlatformContext(user.id), email: user.email ?? '' }
    : null;
});

/** For platform pages and actions. Anyone else is sent to the sign-in page. */
export async function requirePlatformAdmin(): Promise<{ context: PlatformContext; email: string }> {
  const found = await resolve();
  if (!found) redirect('/login');
  return found;
}

/** Never redirects: lets the home page decide where a signed-in person belongs. */
export const isPlatformAdminSignedIn = async () => !!(await resolve());
