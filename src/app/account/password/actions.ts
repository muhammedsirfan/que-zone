'use server';

import { redirect } from 'next/navigation';
import { requireSession } from '@/server/auth/actor';
import { createSupabaseServerClient } from '@/server/auth/supabase';
import { markPasswordChanged } from '@/server/services/users';
import { ChangePasswordSchema } from '@/shared/schemas/auth';
import { STRINGS } from '@/shared/strings/en';

export type PasswordState = { error?: string };

export async function changePassword(_previous: PasswordState, formData: FormData): Promise<PasswordState> {
  const { actor } = await requireSession({ allowPendingPassword: true });
  const parsed = ChangePasswordSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? STRINGS.password.failed };

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: STRINGS.password.failed };

  await markPasswordChanged(actor);
  redirect('/dashboard');
}
