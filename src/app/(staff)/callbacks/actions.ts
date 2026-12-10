'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { markCallbackDone } from '@/server/services/tracking';

export async function callbackDoneAction(callbackId: string) {
  const actor = await getActorContext();
  const result = await toActionResult(() => markCallbackDone(actor, callbackId));
  if (result.ok) {
    revalidatePath('/callbacks');
    revalidatePath('/dashboard');
  }
  return result;
}
