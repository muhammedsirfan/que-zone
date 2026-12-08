/** Stage records for workflow tests. The record services arrive in milestones M5 and M6. */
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
        .values({ ...ref, amountMinor: 25000, currency: 'AED' })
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
  handover: (ref: Ref) =>
    insert((tx) =>
      tx.insert(s.handovers).values({ ...ref, collectedByName: 'Customer', collectedAt: new Date() }),
    ),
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
