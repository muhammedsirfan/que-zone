import { createClient } from '@supabase/supabase-js';
import { getEnv } from '@/server/env';
import { AppError, ConflictError } from '@/server/lib/errors';
import { STRINGS } from '@/shared/strings/en';

function admin() {
  const env = getEnv();
  return createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.admin;
}

/** `appMetadata` can only be written with the secret key, so a user cannot grant it to themselves. */
export async function createAuthUser(
  email: string,
  password: string,
  appMetadata?: Record<string, unknown>,
): Promise<string> {
  const { data, error } = await admin().createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: appMetadata,
  });
  if (error?.code === 'email_exists') {
    throw new ConflictError('QZ_EMAIL_IN_USE', STRINGS.errors.QZ_EMAIL_IN_USE);
  }
  if (error || !data.user) throw new AppError('QZ_AUTH_USER', STRINGS.errors.QZ_INTERNAL, error?.code);
  return data.user.id;
}

export async function deleteAuthUser(userId: string): Promise<void> {
  await admin().deleteUser(userId);
}

/**
 * A one-use link that signs the person in and takes them to "choose a password" (M33). It is a Supabase
 * recovery token sent to our own `/auth/confirm`, so it works on any device and one link serves both the
 * email and the copy box. A new link replaces the old one. It lasts `otp_expiry` (24 hours). Never logged.
 */
export async function signInLink(email: string): Promise<string> {
  const { data, error } = await admin().generateLink({ type: 'recovery', email });
  const hash = data?.properties?.hashed_token;
  if (error || !hash) throw new AppError('QZ_AUTH_USER', STRINGS.errors.QZ_INTERNAL, error?.code);
  const url = new URL('/auth/confirm', getEnv().APP_BASE_URL);
  url.searchParams.set('token_hash', hash);
  url.searchParams.set('type', 'recovery');
  return url.toString();
}
