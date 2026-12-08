'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { addNote, correctNote } from '@/server/services/notes';
import { assignTechnician } from '@/server/services/tickets';
import { releaseHold, setHold, transition } from '@/server/services/workflow';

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

/** Refreshes the page even after a refusal, so that a stale screen shows the current state. */
async function onTicket<T>(ticketId: string, work: () => Promise<T>) {
  const result = await toActionResult(work);
  revalidatePath(`/tickets/${ticketId}`);
  return result.ok ? { ok: true as const } : { ok: false as const, error: result.error.message };
}

export async function transitionAction(input: { ticketId: string } & Record<string, unknown>) {
  const actor = await getActorContext();
  return onTicket(input.ticketId, () => transition(actor, input));
}

export async function setHoldAction(input: { ticketId: string } & Record<string, unknown>) {
  const actor = await getActorContext();
  return onTicket(input.ticketId, () => setHold(actor, input));
}

export async function releaseHoldAction(input: { ticketId: string; expectedVersion: number }) {
  const actor = await getActorContext();
  return onTicket(input.ticketId, () => releaseHold(actor, input));
}

export async function assignAction(input: {
  ticketId: string;
  technicianId: string | null;
  expectedVersion: number;
}) {
  const actor = await getActorContext();
  return onTicket(input.ticketId, () => assignTechnician(actor, input));
}
