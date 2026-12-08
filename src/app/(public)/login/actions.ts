'use server';

import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/server/auth/supabase';
import { loadSession } from '@/server/services/users';
import { LoginSchema } from '@/shared/schemas/auth';
import { STRINGS } from '@/shared/strings/en';

export type LoginState = { error?: string; email?: string };

export async function signIn(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get('email') ?? '');
  const parsed = LoginSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: STRINGS.auth.invalidCredentials, email };

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error || !data.user) return { error: STRINGS.auth.invalidCredentials, email };

  const session = await loadSession(data.user.id, randomUUID());
  if (!session) {
    await supabase.auth.signOut();
    return { error: STRINGS.auth.noAccess, email };
  }
  redirect(session.member.mustChangePassword ? '/account/password' : '/dashboard');
}

export async function signOut(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut();
  redirect('/login');
}
