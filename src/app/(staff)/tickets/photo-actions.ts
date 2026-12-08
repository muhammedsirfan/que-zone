'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { confirmUpload, requestUpload } from '@/server/services/photos';

export async function requestUploadAction(input: unknown) {
  const actor = await getActorContext();
  return toActionResult(() => requestUpload(actor, input));
}

export async function confirmUploadAction(input: {
  ticketId: string;
  path: string;
  width: number;
  height: number;
}) {
  const actor = await getActorContext();
  const result = await toActionResult(() => confirmUpload(actor, input));
  if (result.ok) revalidatePath(`/tickets/${input.ticketId}`);
  return result;
}
