import { and, asc, desc, eq, gt, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { ApprovalChannel } from '@/shared/domain/enums';
import {
  approvals,
  estimateLines,
  estimates,
  handoverItemChecks,
  handovers,
  inspections,
  memberships,
  repairEntries,
  testResults,
  ticketItems,
  tickets,
} from '@/server/db/schema';
import { currentTx, withActor, type Tx } from '@/server/db/with-actor';
import { isUniqueViolation } from '@/server/lib/db-errors';
import { ConflictError, NotFoundError, WorkflowError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import * as events from '@/server/services/events';
import {
  assertCan,
  assertCanOnTicket,
  can,
  type ActorContext,
  type PermissionKey,
} from '@/server/services/permissions';
import { resolveScan } from '@/server/services/qr';
import { getBusiness } from '@/server/services/tenancy';
import { completeTicket, getCurrentStep, transition } from '@/server/services/workflow';
import { fromZonedInput } from '@/shared/domain/dates';
import { computeEstimate } from '@/shared/domain/estimate';
import { toMinor } from '@/shared/domain/money';
import {
  type EstimateLineFields,
  ApprovalFields,
  ApprovalSchema,
  EstimateFields,
  EstimateSchema,
  HandoverCheckSchema,
  HandoverFields,
  HandoverScanSchema,
  HandoverSchema,
  InspectionFields,
  InspectionSchema,
  RepairFields,
  RepairSchema,
  TestFields,
  TestSchema,
} from '@/shared/schemas/records';
import { STRINGS } from '@/shared/strings/en';

/**
 * Each record type, who may write it and at which steps (PLAN §10.1, Q36). `perVisit` types are separate
 * records for each time the ticket is at the step; the others are one record that later rows replace.
 */
const KINDS = {
  inspections: { source: inspections, permission: 'inspection.record', stages: ['inspection'] },
  // A price can still change while the customer is being asked (PLAN Q9).
  estimates: { source: estimates, permission: 'estimate.create', stages: ['estimate', 'approval'] },
  approvals: { source: approvals, permission: 'approval.record', stages: ['approval'] },
  repair_entries: {
    source: repairEntries,
    permission: 'repair.record',
    stages: ['repair'],
    perVisit: true,
  },
  test_results: { source: testResults, permission: 'test.record', stages: ['testing'], perVisit: true },
  handovers: { source: handovers, permission: 'handover.record', stages: ['handover'], perVisit: true },
} as const;
export type RecordTable = keyof typeof KINDS;

type Kind = {
  source: typeof inspections;
  permission: PermissionKey;
  stages: readonly string[];
  perVisit?: boolean;
};
// The tables share the columns used generically; their own columns are typed where they are read.
const kindOf = (table: RecordTable) => KINDS[table] as unknown as Kind;

const wrongStep = () => new WorkflowError('QZ_WRONG_STEP', undefined, STRINGS.errors.QZ_WRONG_STEP);
const outdatedEstimate = () => new ConflictError('QZ_ESTIMATE_OUTDATED', STRINGS.errors.QZ_ESTIMATE_OUTDATED);
const superseded = () => new ConflictError('QZ_RECORD_SUPERSEDED', STRINGS.errors.QZ_RECORD_SUPERSEDED);

/**
 * Locks the ticket for the rest of the transaction, so records and stage moves on one ticket happen one at
 * a time. A record is written only on an open ticket that is at the record's step.
 */
async function lockForRecord(tx: Tx, actor: ActorContext, ticketId: string, table: RecordTable) {
  const [ticket] = await tx
    .select()
    .from(tickets)
    .where(and(eq(tickets.id, ticketId), eq(tickets.businessId, actor.businessId), isNull(tickets.deletedAt)))
    .for('update');
  if (!ticket) throw new NotFoundError();
  const { permission, stages } = kindOf(table);
  assertCan(actor, permission, { type: 'ticket', assignedTechnicianId: ticket.assignedTechnicianId });
  if (ticket.closedAt)
    throw new WorkflowError('QZ_TICKET_CLOSED', undefined, STRINGS.errors.QZ_TICKET_CLOSED);
  const step = await getCurrentStep(actor, ticketId);
  if (!stages.includes(step.stageKey)) throw wrongStep();
  return { ticket, step };
}

/** All rows of one record type on a ticket, newest first. */
async function rowsOf<T extends RecordTable>(tx: Tx, actor: ActorContext, table: T, ticketId: string) {
  const { source } = kindOf(table);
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
    ...(row as unknown as (typeof KINDS)[T]['source']['$inferSelect']),
    byName,
  }));
}

type Row = { id: string; supersedesId: string | null; createdAt: Date };

/** One record type: the current row is the newest that no other row supersedes (PLAN §5.3). */
function split<R extends Row>(rows: R[]) {
  const replaced = new Set(rows.map((r) => r.supersedesId));
  const current = rows.find((r) => !replaced.has(r.id)) ?? null;
  return { current, previous: rows.filter((r) => r !== current) };
}

/** Separate records, newest first, each with the versions it replaced. */
function chains<R extends Row>(rows: R[]) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  const replaced = new Set(rows.map((r) => r.supersedesId));
  return rows
    .filter((r) => !replaced.has(r.id))
    .map((current) => {
      const previous: R[] = [];
      for (let id = current.supersedesId; id; id = byId.get(id)?.supersedesId ?? null) {
        const older = byId.get(id);
        if (older) previous.push(older);
      }
      return { current, previous };
    });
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
  input: {
    lines?: EstimateLineFields[];
    amount?: string;
    currency: string;
    notes?: string;
  },
  taxRateBp: number,
) {
  // The schema has already checked that every amount fits the currency.
  const lines = input.lines ?? [];
  const totals =
    lines.length > 0
      ? computeEstimate(lines, taxRateBp, input.currency)
      : (() => {
          // The older single price: no lines, no tax.
          const amount = toMinor(input.amount ?? '0', input.currency)!;
          return { lineTotals: [], subtotalMinor: amount, taxMinor: 0, totalMinor: amount };
        })();
  const row = onlyRow(
    await tx
      .insert(estimates)
      .values({
        ...at,
        amountMinor: totals.totalMinor,
        subtotalMinor: totals.subtotalMinor,
        taxRateBp: lines.length > 0 ? taxRateBp : 0,
        taxMinor: totals.taxMinor,
        currency: input.currency,
        notes: input.notes,
      })
      .returning({ id: estimates.id }),
  );
  if (lines.length > 0) {
    // Not `.returning()`: nothing here needs the rows back.
    await tx.insert(estimateLines).values(
      lines.map((line, position) => ({
        businessId: actor.businessId,
        ticketId: at.ticketId,
        estimateId: row.id,
        position,
        kind: line.kind,
        description: line.description,
        quantity: line.quantity,
        unitPriceMinor: toMinor(line.unitPrice, input.currency)!,
      })),
    );
  }
  await announce(tx, actor, 'estimate.created', at.ticketId, row.id, at.supersedesId);
  return row;
}

async function insertApproval(
  tx: Tx,
  actor: ActorContext,
  at: Base,
  input: {
    estimateId: string;
    decision: 'approved' | 'rejected';
    decidedByName: string;
    decidedAt: Date;
    channel?: ApprovalChannel;
  },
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

async function insertRepair(tx: Tx, actor: ActorContext, at: Base, input: { notes: string }) {
  const row = onlyRow(
    await tx
      .insert(repairEntries)
      .values({ ...at, notes: input.notes })
      .returning({ id: repairEntries.id }),
  );
  await announce(tx, actor, 'repair.recorded', at.ticketId, row.id, at.supersedesId);
  return row;
}

async function insertTest(
  tx: Tx,
  actor: ActorContext,
  at: Base,
  input: { outcome: 'passed' | 'failed'; notes?: string },
) {
  const row = onlyRow(
    await tx
      .insert(testResults)
      .values({ ...at, ...input })
      .returning({ id: testResults.id }),
  );
  await announce(tx, actor, 'test.recorded', at.ticketId, row.id, at.supersedesId);
  return row;
}

/** A form that moves the ticket is refused if the ticket changed since it was shown. */
function assertNotStale(ticket: { version: number }, then?: { expectedVersion?: number }) {
  if (then?.expectedVersion !== undefined && then.expectedVersion !== ticket.version) {
    throw new ConflictError('QZ_STALE', STRINGS.errors.QZ_STALE);
  }
}

export async function recordInspection(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const input = InspectionSchema.parse(raw);
  return write(actor, async (tx) => {
    await lockForRecord(tx, actor, input.ticketId, 'inspections');
    return insertInspection(tx, actor, base(actor, input.ticketId), input);
  });
}

export async function createEstimate(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const input = EstimateSchema.parse(raw);
  const { settings } = await getBusiness(actor);
  return write(actor, async (tx) => {
    await lockForRecord(tx, actor, input.ticketId, 'estimates');
    return insertEstimate(tx, actor, base(actor, input.ticketId), input, settings.tax.rateBp);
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
    const { ticket } = await lockForRecord(tx, actor, input.ticketId, 'approvals');
    const latest = split(await rowsOf(tx, actor, 'estimates', input.ticketId)).current;
    if (latest?.id !== input.estimateId) throw outdatedEstimate();
    // Checked before the insert, so a form sent twice cannot save the decision twice.
    assertNotStale(ticket, then);
    const row = await insertApproval(tx, actor, base(actor, input.ticketId), {
      estimateId: input.estimateId,
      decision: input.decision,
      decidedByName: input.decidedByName,
      decidedAt: fromZonedInput(input.decidedAt, timezone),
      channel: input.channel,
    });
    if (then) await transition(actor, { ...then, ticketId: input.ticketId });
    return row;
  });
}

export async function recordRepair(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const input = RepairSchema.parse(raw);
  return write(actor, async (tx) => {
    await lockForRecord(tx, actor, input.ticketId, 'repair_entries');
    return insertRepair(tx, actor, base(actor, input.ticketId), input);
  });
}

/** Like recordApproval: with `then`, the result and the stage move are saved together or not at all. */
export async function recordTestResult(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const { then, ticketId, ...input } = TestSchema.parse(raw);
  return write(actor, async (tx) => {
    const { ticket } = await lockForRecord(tx, actor, ticketId, 'test_results');
    assertNotStale(ticket, then);
    const row = await insertTest(tx, actor, base(actor, ticketId), input);
    if (then) await transition(actor, { ...then, ticketId });
    return row;
  });
}

/** The item has left: records who took it and closes the ticket in the same transaction. */
export async function recordHandover(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const input = HandoverSchema.parse(raw);
  const { timezone } = await getBusiness(actor);
  return write(actor, async (tx) => {
    await lockForRecord(tx, actor, input.ticketId, 'handovers');
    const row = onlyRow(
      await tx
        .insert(handovers)
        .values({
          ...base(actor, input.ticketId),
          collectedByName: input.collectedByName,
          collectedAt: fromZonedInput(input.collectedAt, timezone),
          notes: input.notes,
        })
        .returning({ id: handovers.id }),
    );
    await announce(tx, actor, 'ticket.handed_over', input.ticketId, row.id);
    await completeTicket(actor, { ticketId: input.ticketId });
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
  // The table and id come from the caller; anything unknown or malformed does not exist.
  if (!Object.hasOwn(KINDS, table) || !z.uuid().safeParse(recordId).success) throw new NotFoundError();
  const { source, perVisit } = kindOf(table);
  const { timezone, settings } = await getBusiness(actor);
  return write(actor, async (tx) => {
    const [original] = await tx
      .select({ ticketId: source.ticketId, createdAt: source.createdAt })
      .from(source)
      .where(and(eq(source.id, recordId), eq(source.businessId, actor.businessId)));
    if (!original) throw new NotFoundError();
    const { ticketId } = original;
    const { step } = await lockForRecord(tx, actor, ticketId, table);
    // Work from an earlier visit to this step is history and stays as it was.
    if (perVisit && original.createdAt <= step.enteredAt) throw wrongStep();
    const rows = await rowsOf(tx, actor, table, ticketId);
    const isCurrent = perVisit
      ? chains(rows).some((c) => c.current.id === recordId)
      : split(rows).current?.id === recordId;
    if (!isCurrent) throw superseded();
    const at = base(actor, ticketId, recordId);

    const insert = () => {
      switch (table) {
        case 'inspections':
          return insertInspection(tx, actor, at, InspectionFields.parse(raw));
        case 'estimates':
          return insertEstimate(tx, actor, at, EstimateFields.parse(raw), settings.tax.rateBp);
        case 'repair_entries':
          return insertRepair(tx, actor, at, RepairFields.parse(raw));
        case 'test_results':
          return insertTest(tx, actor, at, TestFields.parse(raw));
        case 'approvals': {
          const fields = ApprovalFields.parse(raw);
          const replaced = rows.find((r) => r.id === recordId) as unknown as typeof approvals.$inferSelect;
          return insertApproval(tx, actor, at, {
            ...fields,
            // The corrected decision stays on the estimate it was about.
            estimateId: replaced.estimateId,
            decidedAt: fromZonedInput(fields.decidedAt, timezone),
          });
        }
        // A handover closes the ticket, so it is never reached while a change is possible.
        default:
          HandoverFields.parse(raw);
          throw wrongStep();
      }
    };
    return insert().catch((error: unknown) => {
      if (isUniqueViolation(error, `${table}_one_correction`)) throw superseded();
      throw error;
    });
  });
}

/** Each live item with whether it is ticked for this handover (Q84). Rows from before the step do not count. */
async function itemChecks(tx: Tx, actor: ActorContext, ticketId: string, since: Date) {
  const items = await tx
    .select({
      id: ticketItems.id,
      position: ticketItems.position,
      itemType: ticketItems.itemType,
      brand: ticketItems.brand,
      model: ticketItems.model,
      identifier: ticketItems.identifier,
    })
    .from(ticketItems)
    .where(
      and(
        eq(ticketItems.businessId, actor.businessId),
        eq(ticketItems.ticketId, ticketId),
        isNull(ticketItems.deletedAt),
      ),
    )
    .orderBy(asc(ticketItems.position));
  const checks = await tx
    .select({
      itemId: handoverItemChecks.itemId,
      checked: handoverItemChecks.checked,
      method: handoverItemChecks.method,
      at: handoverItemChecks.createdAt,
    })
    .from(handoverItemChecks)
    .where(
      and(
        eq(handoverItemChecks.businessId, actor.businessId),
        eq(handoverItemChecks.ticketId, ticketId),
        gt(handoverItemChecks.createdAt, since),
      ),
    )
    .orderBy(asc(handoverItemChecks.createdAt));
  const newest = new Map(checks.map((c) => [c.itemId, c]));
  return items.map((item) => {
    const check = newest.get(item.id);
    return { ...item, checked: check?.checked === true, method: check?.checked ? check.method : null };
  });
}

/** Ticks or unticks one item at the handover desk. The row is appended; nothing is changed (Q84). */
export async function setHandoverCheck(actor: ActorContext, raw: unknown): Promise<void> {
  const input = HandoverCheckSchema.parse(raw);
  await write(actor, async (tx) => {
    await lockForRecord(tx, actor, input.ticketId, 'handovers');
    await insertCheck(tx, actor, input.ticketId, input.itemId, input.checked, 'manual');
  });
}

async function insertCheck(
  tx: Tx,
  actor: ActorContext,
  ticketId: string,
  itemId: string,
  checked: boolean,
  method: 'scan' | 'manual',
) {
  const [item] = await tx
    .select({ id: ticketItems.id })
    .from(ticketItems)
    .where(
      and(
        eq(ticketItems.id, itemId),
        eq(ticketItems.ticketId, ticketId),
        eq(ticketItems.businessId, actor.businessId),
        isNull(ticketItems.deletedAt),
      ),
    );
  if (!item) throw new NotFoundError();
  await tx
    .insert(handoverItemChecks)
    .values({ businessId: actor.businessId, ticketId, itemId, checked, method, createdBy: actor.userId });
  await audit.record(
    tx,
    actor,
    checked ? 'handover.item_checked' : 'handover.item_unchecked',
    'ticket',
    ticketId,
    undefined,
    { itemId, method },
  );
}

/**
 * A sticker was scanned at the handover desk: this ticket's next unticked item is ticked (Q65). A sticker of
 * another ticket, or one that is not valid, ticks nothing and says so. `itemId` is null when every item was
 * already ticked.
 */
export async function scanHandoverItem(
  actor: ActorContext,
  raw: unknown,
): Promise<{ itemId: string | null }> {
  const input = HandoverScanSchema.parse(raw);
  const found = await resolveScan(actor, input.token);
  if (found?.ticketId !== input.ticketId) {
    throw new WorkflowError('QZ_WRONG_TICKET_SCAN', undefined, STRINGS.errors.QZ_WRONG_TICKET_SCAN);
  }
  return write(actor, async (tx) => {
    const { step } = await lockForRecord(tx, actor, input.ticketId, 'handovers');
    const next = (await itemChecks(tx, actor, input.ticketId, step.enteredAt)).find((i) => !i.checked);
    if (!next) return { itemId: null };
    await insertCheck(tx, actor, input.ticketId, next.id, true, 'scan');
    return { itemId: next.id };
  });
}

/** Everything recorded on a ticket, and what this person may add or change right now. */
export async function listRecords(actor: ActorContext, ticketId: string) {
  const resource = await assertCanOnTicket(actor, 'ticket.read', ticketId);
  return withActor(actor, async (tx) => {
    const [ticket] = await tx
      .select({ closed: sql<boolean>`${tickets.closedAt} is not null` })
      .from(tickets)
      .where(and(eq(tickets.id, ticketId), eq(tickets.businessId, actor.businessId)));
    const step = await getCurrentStep(actor, ticketId);
    const may = (table: RecordTable) => {
      const { permission, stages } = kindOf(table);
      return !ticket?.closed && stages.includes(step.stageKey) && can(actor, permission, resource);
    };
    const one = async <T extends RecordTable>(table: T) => ({
      ...split(await rowsOf(tx, actor, table, ticketId)),
      canChange: may(table),
    });
    const many = async <T extends RecordTable>(table: T) => {
      const allowed = may(table);
      return chains(await rowsOf(tx, actor, table, ticketId)).map((chain) => {
        const thisRound =
          kindOf(table).stages.includes(step.stageKey) && chain.current.createdAt > step.enteredAt;
        return { ...chain, thisRound, canChange: allowed && thisRound };
      });
    };
    // M17: each estimate version with its lines.
    const estimate = await one('estimates');
    const versions = [estimate.current, ...estimate.previous].flatMap((e) => (e ? [e.id] : []));
    const lineRows = versions.length
      ? await tx
          .select()
          .from(estimateLines)
          .where(
            and(eq(estimateLines.businessId, actor.businessId), inArray(estimateLines.estimateId, versions)),
          )
          .orderBy(asc(estimateLines.position))
      : [];
    const withLines = <E extends { id: string }>(e: E) => ({
      ...e,
      lines: lineRows.filter((l) => l.estimateId === e.id),
    });
    const handoverItems = await itemChecks(tx, actor, ticketId, step.enteredAt);
    return {
      canAdd: {
        inspection: may('inspections'),
        estimate: may('estimates'),
        approval: may('approvals'),
        repair: may('repair_entries'),
        test: may('test_results'),
        handover: may('handovers'),
      },
      inspection: await one('inspections'),
      estimate: {
        current: estimate.current ? withLines(estimate.current) : null,
        previous: estimate.previous.map(withLines),
        canChange: estimate.canChange,
      },
      handoverItems,
      /** True while the ticket sits at the step where the customer's answer is written down. */
      atApprovalStep: !ticket?.closed && kindOf('approvals').stages.includes(step.stageKey),
      approval: await one('approvals'),
      repair: await many('repair_entries'),
      test: await many('test_results'),
      handover: await many('handovers'),
    };
  });
}

export type TicketRecords = Awaited<ReturnType<typeof listRecords>>;
