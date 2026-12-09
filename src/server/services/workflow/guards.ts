import { and, asc, desc, eq, gt, inArray, isNull, notExists, sql } from 'drizzle-orm';
import { alias, type PgColumn } from 'drizzle-orm/pg-core';
import {
  approvals,
  estimates,
  handoverItemChecks,
  handovers,
  inspections,
  repairEntries,
  testResults,
  ticketHistory,
  ticketItems,
  workflowStages,
} from '@/server/db/schema';
import type { Tx } from '@/server/db/with-actor';
import { STRINGS } from '@/shared/strings/en';
import { GUARD_PARAMS, type GuardKey, type GuardRef } from './guard-keys';

export interface GuardTicket {
  id: string;
  businessId: string;
  assignedTechnicianId: string | null;
  closedAt: Date | null;
}
export interface GuardContext {
  tx: Tx;
  ticket: GuardTicket;
}
export interface GuardFailure {
  code: string;
  message: string;
}
/** Returns null when the guard passes. */
type Guard = (context: GuardContext, params: unknown) => Promise<GuardFailure | null>;

type RecordTable =
  | typeof inspections
  | typeof estimates
  | typeof approvals
  | typeof repairEntries
  | typeof testResults
  | typeof handovers;

const failure = (code: keyof typeof STRINGS.guards): GuardFailure => ({
  code,
  message: STRINGS.guards[code],
});

/** Records are append-only; "current" means no newer row supersedes it. */
function current(tx: Tx, table: RecordTable, ticket: GuardTicket) {
  const newer = alias(table, 'newer') as unknown as typeof inspections;
  return and(
    eq(table.businessId, ticket.businessId),
    eq(table.ticketId, ticket.id),
    notExists(
      tx
        .select({ one: sql`1` })
        .from(newer)
        .where(eq(newer.supersedesId, table.id)),
    ),
  );
}

/** Only rows created after the ticket last entered the stage count, so repair/testing loops work. */
function sinceEntering(tx: Tx, createdAt: PgColumn, ticket: GuardTicket, stageKey: string) {
  const entered = tx
    .select({ at: sql`max(${ticketHistory.occurredAt})` })
    .from(ticketHistory)
    .innerJoin(workflowStages, eq(workflowStages.id, ticketHistory.toStageId))
    .where(
      and(
        eq(ticketHistory.ticketId, ticket.id),
        inArray(ticketHistory.event, ['created', 'stage_changed']),
        eq(workflowStages.key, stageKey),
      ),
    );
  return gt(createdAt, sql`(${entered})`);
}

export const GUARDS: Record<GuardKey, Guard> = {
  technician_assigned: async ({ ticket }) =>
    ticket.assignedTechnicianId ? null : failure('technician_assigned'),

  inspection_recorded: async ({ tx, ticket }) => {
    const rows = await tx
      .select({ id: inspections.id })
      .from(inspections)
      .where(current(tx, inspections, ticket))
      .limit(1);
    return rows.length ? null : failure('inspection_recorded');
  },

  estimate_exists: async ({ tx, ticket }) => {
    const rows = await tx
      .select({ id: estimates.id })
      .from(estimates)
      .where(current(tx, estimates, ticket))
      .limit(1);
    return rows.length ? null : failure('estimate_exists');
  },

  approval_is: async ({ tx, ticket }, params) => {
    const { decision } = GUARD_PARAMS.approval_is.parse(params);
    const failed = failure(decision === 'approved' ? 'approval_approved' : 'approval_rejected');
    const [estimate] = await tx
      .select({ id: estimates.id })
      .from(estimates)
      .where(current(tx, estimates, ticket))
      .orderBy(desc(estimates.createdAt))
      .limit(1);
    if (!estimate) return failed;
    const [approval] = await tx
      .select({ decision: approvals.decision })
      .from(approvals)
      .where(and(current(tx, approvals, ticket), eq(approvals.estimateId, estimate.id)))
      .orderBy(desc(approvals.createdAt))
      .limit(1);
    return approval?.decision === decision ? null : failed;
  },

  repair_recorded: async ({ tx, ticket }) => {
    const rows = await tx
      .select({ id: repairEntries.id })
      .from(repairEntries)
      .where(
        and(current(tx, repairEntries, ticket), sinceEntering(tx, repairEntries.createdAt, ticket, 'repair')),
      )
      .limit(1);
    return rows.length ? null : failure('repair_recorded');
  },

  latest_test_is: async ({ tx, ticket }, params) => {
    const { outcome } = GUARD_PARAMS.latest_test_is.parse(params);
    const [test] = await tx
      .select({ outcome: testResults.outcome })
      .from(testResults)
      .where(
        and(current(tx, testResults, ticket), sinceEntering(tx, testResults.createdAt, ticket, 'testing')),
      )
      .orderBy(desc(testResults.createdAt))
      .limit(1);
    return test?.outcome === outcome ? null : failure(outcome === 'passed' ? 'test_passed' : 'test_failed');
  },

  handover_recorded: async ({ tx, ticket }) => {
    const rows = await tx
      .select({ id: handovers.id })
      .from(handovers)
      .where(and(current(tx, handovers, ticket), sinceEntering(tx, handovers.createdAt, ticket, 'handover')))
      .limit(1);
    return rows.length ? null : failure('handover_recorded');
  },

  /** Every live item's newest tick since the ticket entered Handover says "ticked" (Q84). */
  all_items_checked: async ({ tx, ticket }) => {
    const items = await tx
      .select({ id: ticketItems.id })
      .from(ticketItems)
      .where(
        and(
          eq(ticketItems.businessId, ticket.businessId),
          eq(ticketItems.ticketId, ticket.id),
          isNull(ticketItems.deletedAt),
        ),
      );
    const checks = await tx
      .select({ itemId: handoverItemChecks.itemId, checked: handoverItemChecks.checked })
      .from(handoverItemChecks)
      .where(
        and(
          eq(handoverItemChecks.businessId, ticket.businessId),
          eq(handoverItemChecks.ticketId, ticket.id),
          sinceEntering(tx, handoverItemChecks.createdAt, ticket, 'handover'),
        ),
      )
      .orderBy(asc(handoverItemChecks.createdAt));
    // Later rows overwrite earlier ones.
    const state = new Map(checks.map((c) => [c.itemId, c.checked]));
    return items.every((i) => state.get(i.id) === true) ? null : failure('all_items_checked');
  },

  ticket_closed: async ({ ticket }) => (ticket.closedAt ? null : failure('ticket_closed')),
};

export async function runGuards(context: GuardContext, guards: GuardRef[]): Promise<GuardFailure[]> {
  const failures: GuardFailure[] = [];
  for (const { key, params } of guards) {
    // An unknown key in the data must block, never pass.
    const guard = Object.hasOwn(GUARDS, key) ? GUARDS[key as GuardKey] : undefined;
    const result = guard ? await guard(context, params) : failure('unknown');
    if (result) failures.push(result);
  }
  return failures;
}
