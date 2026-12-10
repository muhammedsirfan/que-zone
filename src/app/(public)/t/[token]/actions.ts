'use server';

import { revalidatePath } from 'next/cache';
import { toActionResult } from '@/server/lib/action-result';
import { decide, requestCallback } from '@/server/services/tracking';

/** No sign-in: the token in the address is the proof. Both calls are rate limited in the service. */
export async function decideAction(token: string, input: unknown) {
  const result = await toActionResult(() => decide(token, input));
  revalidatePath('/t/[token]', 'page');
  return result.ok ? { ok: true as const } : { ok: false as const, error: result.error.message };
}

export async function callbackAction(token: string, input: unknown) {
  const result = await toActionResult(() => requestCallback(token, input));
  revalidatePath('/t/[token]', 'page');
  return result.ok ? { ok: true as const } : { ok: false as const, error: result.error.message };
}
