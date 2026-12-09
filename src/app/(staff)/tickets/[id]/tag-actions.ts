'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { regenerateTag, revokeTag } from '@/server/services/qr';

export async function changeTagAction(ticketId: string, action: 'regenerate' | 'revoke') {
  const actor = await getActorContext();
  const result = await toActionResult(() =>
    action === 'revoke' ? revokeTag(actor, ticketId) : regenerateTag(actor, ticketId),
  );
  if (result.ok) revalidatePath(`/tickets/${ticketId}`);
  return result;
}
