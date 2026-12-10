import 'server-only';
import { notFound, redirect } from 'next/navigation';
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
  if (!user) return null;
  return isPlatformUser(user) ? { context: makePlatformContext(user.id), email: user.email ?? '' } : 'other';
});

/**
 * For platform pages and actions. A signed-out visitor is sent to the sign-in page; a signed-in staff member
 * gets "not found", as staff pages do for what a role may not open (sending them to sign-in again looked broken).
 */
export async function requirePlatformAdmin(): Promise<{ context: PlatformContext; email: string }> {
  const found = await resolve();
  if (!found) redirect('/login');
  if (found === 'other') notFound();
  return found;
}

/** Never redirects: lets the home page decide where a signed-in person belongs. */
export const isPlatformAdminSignedIn = async () => {
  const found = await resolve();
  return found !== null && found !== 'other';
};
