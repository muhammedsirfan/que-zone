'use server';

import { revalidatePath } from 'next/cache';
import { toActionResult } from '@/server/lib/action-result';
import { chat, startWebCall, webCallTool } from '@/server/services/assistant';
import { decide, requestCallback, sendMessage } from '@/server/services/tracking';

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

/** A message to the shop (M38). Rate limited in the service. */
export async function messageAction(token: string, input: unknown) {
  const result = await toActionResult(() => sendMessage(token, input));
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

/** Starts a web call (M32): the call row and a one-use token for Google's Live API. */
export async function startCallAction(token: string, input: unknown) {
  const result = await toActionResult(() => startWebCall(token, input));
  return result.ok
    ? { ok: true as const, session: result.data }
    : { ok: false as const, error: result.error.message };
}

/** A tool the agent asked for during the call, run on the server for this ticket only. */
export async function callToolAction(token: string, callId: string, name: string, args: unknown) {
  const result = await toActionResult(() => webCallTool(token, String(callId), String(name), args));
  return result.ok ? result.data : { error: 'The tool is not available right now.' };
}
