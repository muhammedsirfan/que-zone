'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { addNote, correctNote } from '@/server/services/notes';
import {
  correctRecord,
  createEstimate,
  recordApproval,
  recordHandover,
  recordInspection,
  recordRepair,
  recordTestResult,
  scanHandoverItem,
  setHandoverCheck,
  type RecordTable,
} from '@/server/services/records';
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

/** Record forms also need the field errors; the page is refreshed so a stale screen catches up. */
async function onRecord<T>(ticketId: string, work: () => Promise<T>) {
  const result = await toActionResult(work);
  revalidatePath(`/tickets/${ticketId}`);
  return result.ok ? { ok: true as const } : result;
}

export async function inspectionAction(input: { ticketId: string } & Record<string, unknown>) {
  const actor = await getActorContext();
  return onRecord(input.ticketId, () => recordInspection(actor, input));
}

export async function estimateAction(input: { ticketId: string } & Record<string, unknown>) {
  const actor = await getActorContext();
  return onRecord(input.ticketId, () => createEstimate(actor, input));
}

export async function approvalAction(input: { ticketId: string } & Record<string, unknown>) {
  const actor = await getActorContext();
  return onRecord(input.ticketId, () => recordApproval(actor, input));
}

export async function repairAction(input: { ticketId: string } & Record<string, unknown>) {
  const actor = await getActorContext();
  return onRecord(input.ticketId, () => recordRepair(actor, input));
}

export async function testAction(input: { ticketId: string } & Record<string, unknown>) {
  const actor = await getActorContext();
  return onRecord(input.ticketId, () => recordTestResult(actor, input));
}

export async function handoverAction(input: { ticketId: string } & Record<string, unknown>) {
  const actor = await getActorContext();
  return onRecord(input.ticketId, () => recordHandover(actor, input));
}

export async function handoverCheckAction(input: { ticketId: string } & Record<string, unknown>) {
  const actor = await getActorContext();
  return onRecord(input.ticketId, () => setHandoverCheck(actor, input));
}

/** Answers which item was ticked (null: every item already was), so the screen can say so. */
export async function handoverScanAction(input: { ticketId: string } & Record<string, unknown>) {
  const actor = await getActorContext();
  const result = await toActionResult(() => scanHandoverItem(actor, input));
  revalidatePath(`/tickets/${input.ticketId}`);
  return result;
}

export async function correctRecordAction(input: {
  ticketId: string;
  table: RecordTable;
  recordId: string;
  fields: Record<string, unknown>;
}) {
  const actor = await getActorContext();
  return onRecord(input.ticketId, () => correctRecord(actor, input.table, input.recordId, input.fields));
}
