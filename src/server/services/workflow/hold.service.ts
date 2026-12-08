import { currentTx, withActor, type Tx } from '@/server/db/with-actor';
import { WorkflowError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import * as events from '@/server/services/events';
import { assertCan, type ActorContext } from '@/server/services/permissions';
import { CompleteTicketSchema, ReleaseHoldSchema, SetHoldSchema } from '@/shared/schemas/workflow';
import { STRINGS } from '@/shared/strings/en';
import { runGuards } from './guards';
import { writeHistory } from './history.service';
import {
  loadTicket,
  stale,
  ticketResource,
  toState,
  writeEngineColumns,
  type TicketState,
} from './ticket-state';

type Code = 'QZ_TICKET_CLOSED' | 'QZ_ON_HOLD' | 'QZ_NOT_ON_HOLD' | 'QZ_HOLD_NOT_ALLOWED' | 'QZ_NOT_CLOSABLE';
const refuse = (code: Code) => new WorkflowError(code, undefined, STRINGS.errors[code]);

/** Runs the work, then delivers events once this function's own transaction has committed. */
async function thenDispatch(actor: ActorContext, work: (tx: Tx) => Promise<TicketState>) {
  const joined = !!currentTx();
  const result = await withActor(actor, work);
  if (!joined) await events.dispatchPending();
  return result;
}

export async function setHold(actor: ActorContext, raw: unknown): Promise<TicketState> {
  const input = SetHoldSchema.parse(raw);
  return thenDispatch(actor, async (tx) => {
    const { ticket, stage } = await loadTicket(tx, actor, input.ticketId, { lock: true });
    assertCan(actor, 'ticket.hold', ticketResource(ticket));
    if (ticket.version !== input.expectedVersion) throw stale();
    if (ticket.closedAt) throw refuse('QZ_TICKET_CLOSED');
    if (!stage.allowsHold) throw refuse('QZ_HOLD_NOT_ALLOWED');
    if (ticket.onHold) throw refuse('QZ_ON_HOLD');

    const updated = await writeEngineColumns(tx, ticket, {
      onHold: true,
      holdReason: input.reason,
      holdNote: input.note ?? null,
      holdSince: new Date(),
    });
    await writeHistory(tx, actor, {
      ticketId: ticket.id,
      event: 'hold_set',
      reason: input.note,
      data: { holdReason: input.reason },
    });
    await audit.record(tx, actor, 'ticket.hold', 'ticket', ticket.id, undefined, {
      holdReason: input.reason,
    });
    await events.emit(tx, actor, 'ticket.hold_changed', 'ticket', ticket.id, { ticketId: ticket.id });
    return toState(updated, stage.key);
  });
}

export async function releaseHold(actor: ActorContext, raw: unknown): Promise<TicketState> {
  const input = ReleaseHoldSchema.parse(raw);
  return thenDispatch(actor, async (tx) => {
    const { ticket, stage } = await loadTicket(tx, actor, input.ticketId, { lock: true });
    assertCan(actor, 'ticket.hold', ticketResource(ticket));
    if (ticket.version !== input.expectedVersion) throw stale();
    if (!ticket.onHold) throw refuse('QZ_NOT_ON_HOLD');

    const updated = await writeEngineColumns(tx, ticket, {
      onHold: false,
      holdReason: null,
      holdNote: null,
      holdSince: null,
    });
    await writeHistory(tx, actor, { ticketId: ticket.id, event: 'hold_released' });
    await audit.record(tx, actor, 'ticket.release_hold', 'ticket', ticket.id);
    await events.emit(tx, actor, 'ticket.hold_changed', 'ticket', ticket.id, { ticketId: ticket.id });
    return toState(updated, stage.key);
  });
}

/** Closes a ticket waiting in a closable stage. Called when the handover is recorded (milestone M6). */
export async function completeTicket(actor: ActorContext, raw: unknown): Promise<TicketState> {
  const input = CompleteTicketSchema.parse(raw);
  return thenDispatch(actor, async (tx) => {
    const { ticket, stage } = await loadTicket(tx, actor, input.ticketId, { lock: true });
    assertCan(actor, 'handover.record', ticketResource(ticket));
    if (ticket.closedAt) throw refuse('QZ_TICKET_CLOSED');
    if (!stage.closable) throw refuse('QZ_NOT_CLOSABLE');
    const failures = await runGuards({ tx, ticket }, stage.closeGuards);
    if (failures.length) {
      throw new WorkflowError('QZ_GUARD_FAILED', { failures }, failures.map((f) => f.message).join(' '));
    }

    const updated = await writeEngineColumns(tx, ticket, { closedAt: new Date() });
    await writeHistory(tx, actor, { ticketId: ticket.id, event: 'closed' });
    await audit.record(tx, actor, 'ticket.close', 'ticket', ticket.id);
    await events.emit(tx, actor, 'ticket.closed', 'ticket', ticket.id, {
      ticketId: ticket.id,
      ...(updated.resolution ? { resolution: updated.resolution } : {}),
    });
    return toState(updated, stage.key);
  });
}
