'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { addItem, removeItem, updateCustomFields, updateItem } from '@/server/services/tickets';

/** Refreshes the page even after a refusal, so a stale screen shows the current state. */
async function onTicket(ticketId: string, work: () => Promise<unknown>) {
  const result = await toActionResult(work);
  revalidatePath(`/tickets/${ticketId}`);
  return result.ok ? { ok: true as const } : { ok: false as const, error: result.error.message };
}

export async function addItemAction(input: { ticketId: string; expectedVersion: number; item: unknown }) {
  const actor = await getActorContext();
  return onTicket(input.ticketId, () => addItem(actor, input));
}

export async function updateItemAction(input: {
  ticketId: string;
  expectedVersion: number;
  itemId: string;
  item: unknown;
}) {
  const actor = await getActorContext();
  return onTicket(input.ticketId, () => updateItem(actor, input));
}

export async function removeItemAction(input: { ticketId: string; expectedVersion: number; itemId: string }) {
  const actor = await getActorContext();
  return onTicket(input.ticketId, () => removeItem(actor, input));
}

export async function updateFieldsAction(input: {
  ticketId: string;
  expectedVersion: number;
  customFields: Record<string, unknown>;
}) {
  const actor = await getActorContext();
  return onTicket(input.ticketId, () => updateCustomFields(actor, input));
}
