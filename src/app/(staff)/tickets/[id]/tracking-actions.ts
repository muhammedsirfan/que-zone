'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { sendTrackingLink } from '@/server/services/notifications';
import { regenerateTracking, revokeTracking } from '@/server/services/qr';
import { markCallbackDone } from '@/server/services/tracking';

export async function changeTrackingAction(ticketId: string, action: 'regenerate' | 'revoke') {
  const actor = await getActorContext();
  const result = await toActionResult(() =>
    action === 'revoke' ? revokeTracking(actor, ticketId) : regenerateTracking(actor, ticketId),
  );
  if (result.ok) revalidatePath(`/tickets/${ticketId}`);
  return result;
}

export async function callbackDoneAction(ticketId: string, callbackId: string) {
  const actor = await getActorContext();
  const result = await toActionResult(() => markCallbackDone(actor, callbackId));
  if (result.ok) revalidatePath(`/tickets/${ticketId}`);
  return result;
}

export async function emailTrackingAction(ticketId: string) {
  const actor = await getActorContext();
  return toActionResult(() => sendTrackingLink(actor, ticketId));
}
