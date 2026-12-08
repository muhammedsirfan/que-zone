'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { addNote, correctNote } from '@/server/services/notes';

export async function addNoteAction(input: { ticketId: string; body: string; isInternal: boolean }) {
  const actor = await getActorContext();
  const result = await toActionResult(() => addNote(actor, input));
  if (result.ok) revalidatePath(`/tickets/${input.ticketId}`);
  return result;
}

export async function correctNoteAction(input: { noteId: string; body: string }) {
  const actor = await getActorContext();
  const result = await toActionResult(() => correctNote(actor, input));
  if (result.ok) revalidatePath('/tickets/[id]', 'page');
  return result;
}
