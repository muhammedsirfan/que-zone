/** Stage records for workflow tests. The record services arrive in milestones M5 and M6. */
import { and, eq, isNull } from 'drizzle-orm';
import * as s from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { transition, type TransitionResult } from '@/server/services/workflow';
import type { ActorContext } from '@/server/services/permissions';

type Ref = { businessId: string; ticketId: string };

async function insert(work: Parameters<typeof withSystem>[0]) {
  await withSystem(work);
}

export const record = {
  inspection: (ref: Ref) =>
    insert((tx) => tx.insert(s.inspections).values({ ...ref, findings: 'Board fault' })),
  estimate: async (ref: Ref): Promise<string> => {
    const [row] = await withSystem((tx) =>
      tx
        .insert(s.estimates)
        .values({ ...ref, amountMinor: 25000, subtotalMinor: 25000, currency: 'AED' })
        .returning({ id: s.estimates.id }),
    );
    return row!.id;
  },
  approval: (ref: Ref, estimateId: string, decision: 'approved' | 'rejected') =>
    insert((tx) =>
      tx
        .insert(s.approvals)
        .values({ ...ref, estimateId, decision, decidedByName: 'Customer', decidedAt: new Date() }),
    ),
  repair: (ref: Ref) => insert((tx) => tx.insert(s.repairEntries).values({ ...ref, notes: 'Replaced part' })),
  test: (ref: Ref, outcome: 'passed' | 'failed') =>
    insert((tx) => tx.insert(s.testResults).values({ ...ref, outcome })),
  /** The handover record, with every item ticked first (the close guard needs both). */
  handover: (ref: Ref) =>
    insert(async (tx) => {
      const items = await tx
        .select({ id: s.ticketItems.id })
        .from(s.ticketItems)
        .where(and(eq(s.ticketItems.ticketId, ref.ticketId), isNull(s.ticketItems.deletedAt)));
      if (items.length) {
        await tx
          .insert(s.handoverItemChecks)
          .values(items.map((item) => ({ ...ref, itemId: item.id, method: 'manual' })));
      }
      await tx.insert(s.handovers).values({ ...ref, collectedByName: 'Customer', collectedAt: new Date() });
    }),
};

/** Moves a ticket one step. */
export const move = (
  actor: ActorContext,
  ticketId: string,
  from: string,
  to: string,
  extra: Record<string, unknown> = {},
): Promise<TransitionResult> =>
  transition(actor, { ticketId, expectedFromStageKey: from, toStageKey: to, ...extra });
