import { and, desc, eq, isNull } from 'drizzle-orm';
import { approvals, estimates, inspections, memberships, tickets } from '@/server/db/schema';
import { currentTx, withActor, type Tx } from '@/server/db/with-actor';
import { isUniqueViolation } from '@/server/lib/db-errors';
import { ConflictError, NotFoundError, WorkflowError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import * as events from '@/server/services/events';
import {
  assertCan,
  assertCanOnTicket,
  type ActorContext,
  type PermissionKey,
} from '@/server/services/permissions';
import { getBusiness } from '@/server/services/tenancy';
import { transition } from '@/server/services/workflow';
import { fromZonedInput } from '@/shared/domain/dates';
import { toMinor } from '@/shared/domain/money';
import {
  ApprovalFields,
  ApprovalSchema,
  EstimateFields,
  EstimateSchema,
  InspectionFields,
  InspectionSchema,
} from '@/shared/schemas/records';
import { STRINGS } from '@/shared/strings/en';

const TABLES = { inspections, estimates, approvals } as const;
export type RecordTable = keyof typeof TABLES;

const PERMISSION: Record<RecordTable, PermissionKey> = {
  inspections: 'inspection.record',
  estimates: 'estimate.create',
  approvals: 'approval.record',
};

const outdatedEstimate = () => new ConflictError('QZ_ESTIMATE_OUTDATED', STRINGS.errors.QZ_ESTIMATE_OUTDATED);
const superseded = () => new ConflictError('QZ_RECORD_SUPERSEDED', STRINGS.errors.QZ_RECORD_SUPERSEDED);

/**
 * Locks the ticket for the rest of the transaction, so records and stage moves on one ticket happen one at
 * a time. Closed tickets accept no records (PLAN Q36).
 */
async function lockOpenTicket(tx: Tx, actor: ActorContext, ticketId: string, permission: PermissionKey) {
  const [ticket] = await tx
    .select()
    .from(tickets)
    .where(and(eq(tickets.id, ticketId), eq(tickets.businessId, actor.businessId), isNull(tickets.deletedAt)))
    .for('update');
  if (!ticket) throw new NotFoundError();
  assertCan(actor, permission, { type: 'ticket', assignedTechnicianId: ticket.assignedTechnicianId });
  if (ticket.closedAt)
    throw new WorkflowError('QZ_TICKET_CLOSED', undefined, STRINGS.errors.QZ_TICKET_CLOSED);
  return ticket;
}

/** All rows of one record type on a ticket, newest first. The current one is the newest not superseded. */
async function rowsOf<T extends RecordTable>(tx: Tx, actor: ActorContext, table: T, ticketId: string) {
  const source = TABLES[table] as typeof inspections;
  const rows = await tx
    .select({ row: source, byName: memberships.displayName })
    .from(source)
    .leftJoin(
      memberships,
      and(eq(memberships.userId, source.createdBy), eq(memberships.businessId, source.businessId)),
    )
    .where(and(eq(source.businessId, actor.businessId), eq(source.ticketId, ticketId)))
    .orderBy(desc(source.createdAt));
  return rows.map(({ row, byName }) => ({
    ...(row as unknown as (typeof TABLES)[T]['$inferSelect']),
    byName,
  }));
}

function split<R extends { id: string; supersedesId: string | null }>(rows: R[]) {
  const replaced = new Set(rows.map((r) => r.supersedesId));
  const current = rows.find((r) => !replaced.has(r.id)) ?? null;
  return { current, previous: rows.filter((r) => r !== current) };
}

/** Writes the audit row and the event that go with every new record. Payloads carry ids only. */
async function announce(
  tx: Tx,
  actor: ActorContext,
  event: string,
  ticketId: string,
  recordId: string,
  supersedesId?: string,
) {
  const ids = { recordId, ...(supersedesId ? { supersedesId } : {}) };
  await audit.record(
    tx,
    actor,
    supersedesId ? `${event}.corrected` : event,
    'ticket',
    ticketId,
    undefined,
    ids,
  );
  await events.emit(tx, actor, event, 'ticket', ticketId, ids);
}

/** Runs the write in one transaction and delivers its events after it has committed. */
async function write<T>(actor: ActorContext, work: (tx: Tx) => Promise<T>): Promise<T> {
  // A caller with its own transaction dispatches after its own commit.
  const joined = !!currentTx();
  const result = await withActor(actor, work);
  if (!joined) await events.dispatchPending();
  return result;
}

function onlyRow<R>(rows: R[]): R {
  const [row] = rows;
  if (!row) throw new Error('Insert returned no row');
  return row;
}

type Base = { businessId: string; ticketId: string; createdBy: string | null; supersedesId?: string };
const base = (actor: ActorContext, ticketId: string, supersedesId?: string): Base => ({
  businessId: actor.businessId,
  ticketId,
  createdBy: actor.userId,
  supersedesId,
});

async function insertInspection(tx: Tx, actor: ActorContext, at: Base, input: { findings: string }) {
  const row = onlyRow(
    await tx
      .insert(inspections)
      .values({ ...at, findings: input.findings })
      .returning({ id: inspections.id }),
  );
  await announce(tx, actor, 'inspection.recorded', at.ticketId, row.id, at.supersedesId);
  return row;
}

async function insertEstimate(
  tx: Tx,
  actor: ActorContext,
  at: Base,
  input: { amount: string; currency: string; notes?: string },
) {
  const row = onlyRow(
    await tx
      .insert(estimates)
      .values({
        ...at,
        // The schema has already checked that the amount fits the currency.
        amountMinor: toMinor(input.amount, input.currency)!,
        currency: input.currency,
        notes: input.notes,
      })
      .returning({ id: estimates.id }),
  );
  await announce(tx, actor, 'estimate.created', at.ticketId, row.id, at.supersedesId);
  return row;
}

async function insertApproval(
  tx: Tx,
  actor: ActorContext,
  at: Base,
  input: { estimateId: string; decision: 'approved' | 'rejected'; decidedByName: string; decidedAt: Date },
) {
  const row = onlyRow(
    await tx
      .insert(approvals)
      .values({ ...at, ...input })
      .returning({ id: approvals.id }),
  );
  await announce(tx, actor, `estimate.${input.decision}`, at.ticketId, row.id, at.supersedesId);
  return row;
}

export async function recordInspection(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const input = InspectionSchema.parse(raw);
  return write(actor, async (tx) => {
    await lockOpenTicket(tx, actor, input.ticketId, 'inspection.record');
    return insertInspection(tx, actor, base(actor, input.ticketId), input);
  });
}

export async function createEstimate(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const input = EstimateSchema.parse(raw);
  return write(actor, async (tx) => {
    await lockOpenTicket(tx, actor, input.ticketId, 'estimate.create');
    return insertEstimate(tx, actor, base(actor, input.ticketId), input);
  });
}

/**
 * Records the customer's decision on the latest estimate. With `then`, the stage move happens in the same
 * transaction: if the move is refused, the decision is not saved either.
 */
export async function recordApproval(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const { then, ...input } = ApprovalSchema.parse(raw);
  const { timezone } = await getBusiness(actor);
  return write(actor, async (tx) => {
    const ticket = await lockOpenTicket(tx, actor, input.ticketId, 'approval.record');
    const latest = split(await rowsOf(tx, actor, 'estimates', input.ticketId)).current;
    if (latest?.id !== input.estimateId) throw outdatedEstimate();
    // Checked before the insert, so a form sent twice cannot save the decision twice.
    if (then?.expectedVersion !== undefined && then.expectedVersion !== ticket.version) {
      throw new ConflictError('QZ_STALE', STRINGS.errors.QZ_STALE);
    }
    const row = await insertApproval(tx, actor, base(actor, input.ticketId), {
      estimateId: input.estimateId,
      decision: input.decision,
      decidedByName: input.decidedByName,
      decidedAt: fromZonedInput(input.decidedAt, timezone),
    });
    if (then) await transition(actor, { ...then, ticketId: input.ticketId });
    return row;
  });
}

/** A correction is a new row that supersedes the current one. The original is kept. */
export async function correctRecord(
  actor: ActorContext,
  table: RecordTable,
  recordId: string,
  raw: unknown,
): Promise<{ id: string }> {
  const source = TABLES[table] as typeof inspections;
  const { timezone } = await getBusiness(actor);
  return write(actor, async (tx) => {
    const [original] = await tx
      .select({ ticketId: source.ticketId })
      .from(source)
      .where(and(eq(source.id, recordId), eq(source.businessId, actor.businessId)));
    if (!original) throw new NotFoundError();
    const { ticketId } = original;
    await lockOpenTicket(tx, actor, ticketId, PERMISSION[table]);
    const current = split(await rowsOf(tx, actor, table, ticketId)).current;
    if (current?.id !== recordId) throw superseded();
    const at = base(actor, ticketId, recordId);

    const insert = () => {
      if (table === 'inspections') return insertInspection(tx, actor, at, InspectionFields.parse(raw));
      if (table === 'estimates') return insertEstimate(tx, actor, at, EstimateFields.parse(raw));
      const fields = ApprovalFields.parse(raw);
      return insertApproval(tx, actor, at, {
        ...fields,
        // The corrected decision stays on the estimate it was about.
        estimateId: (current as unknown as typeof approvals.$inferSelect).estimateId,
        decidedAt: fromZonedInput(fields.decidedAt, timezone),
      });
    };
    return insert().catch((error: unknown) => {
      if (isUniqueViolation(error, `${table}_one_correction`)) throw superseded();
      throw error;
    });
  });
}

export async function listRecords(actor: ActorContext, ticketId: string) {
  await assertCanOnTicket(actor, 'ticket.read', ticketId);
  return withActor(actor, async (tx) => ({
    inspection: split(await rowsOf(tx, actor, 'inspections', ticketId)),
    estimate: split(await rowsOf(tx, actor, 'estimates', ticketId)),
    approval: split(await rowsOf(tx, actor, 'approvals', ticketId)),
  }));
}

export type TicketRecords = Awaited<ReturnType<typeof listRecords>>;
