'use server';

import { headers } from 'next/headers';
import { z } from 'zod';
import { createSupabaseServerClient } from '@/server/auth/supabase';
import { getEnv } from '@/server/env';
import { RateLimitError } from '@/server/lib/errors';
import { logger } from '@/server/lib/logger';
import { hitLogin } from '@/server/services/ratelimit';
import { STRINGS } from '@/shared/strings/en';

export type ForgotState = { sent?: boolean; error?: string };

/**
 * Asks Supabase Auth to email a reset link (Q91). The answer is the same whether or not the address has
 * an account, so the form cannot be used to find out who has one.
 */
export async function requestReset(_previous: ForgotState, formData: FormData): Promise<ForgotState> {
  const parsed = z.email().safeParse(String(formData.get('email') ?? '').trim());
  if (!parsed.success) return { error: STRINGS.validation.required };
  try {
    await hitLogin(await headers(), parsed.data);
  } catch (error) {
    if (error instanceof RateLimitError) return { error: error.message };
    throw error;
  }
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${getEnv().APP_BASE_URL}/auth/confirm`,
  });
  // Logged, not shown: the person sees the same answer either way.
  if (error) logger.warn('password reset request failed', { error: error.message });
  return { sent: true };
}
