'use server';

import { revalidatePath } from 'next/cache';
import { toActionResult } from '@/server/lib/action-result';
import { chat } from '@/server/services/assistant';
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

/** One chat turn with the assistant (M31). Nothing is saved, so no page needs revalidating. */
export async function chatAction(token: string, input: unknown) {
  const result = await toActionResult(() => chat(token, input));
  return result.ok
    ? { ok: true as const, reply: result.data.reply }
    : { ok: false as const, error: result.error.message };
}
