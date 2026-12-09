'use server';

import { randomUUID } from 'node:crypto';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { isPlatformUser } from '@/server/auth/platform';
import { createSupabaseServerClient } from '@/server/auth/supabase';
import { RateLimitError } from '@/server/lib/errors';
import { hitLogin } from '@/server/services/ratelimit';
import { loadSession } from '@/server/services/users';
import { safeNext } from '@/shared/domain/safe-next';
import { LoginSchema } from '@/shared/schemas/auth';
import { STRINGS } from '@/shared/strings/en';

export type LoginState = { error?: string; email?: string };

export async function signIn(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '');
  const parsed = LoginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: STRINGS.auth.invalidCredentials, email };

  try {
    await hitLogin(await headers(), parsed.data.email);
  } catch (error) {
    if (error instanceof RateLimitError) return { error: error.message, email };
    throw error;
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) return { error: STRINGS.auth.invalidCredentials, email };

  if (isPlatformUser(data.user)) redirect('/platform');

  const session = await loadSession(data.user.id, randomUUID());
  if (!session) {
    await supabase.auth.signOut();
    return { error: STRINGS.auth.noAccess, email };
  }
  if (session.member.mustChangePassword) redirect('/account/password');
  // A scanned sticker brings a signed-out person here first, then on to the ticket (PLAN Q79).
  redirect(safeNext(formData.get('next')) ?? '/dashboard');
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/login');
}
