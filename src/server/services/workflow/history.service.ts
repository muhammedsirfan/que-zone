import { and, asc, desc, eq, inArray, max } from 'drizzle-orm';
import { ticketHistory, tickets, workflowStages } from '@/server/db/schema';
import { withActor, type Tx } from '@/server/db/with-actor';
import { NotFoundError } from '@/server/lib/errors';
import { actorTypeOf, type ActorContext } from '@/server/services/permissions';

type HistoryValues = Omit<
  typeof ticketHistory.$inferInsert,
  'id' | 'businessId' | 'actorType' | 'actorUserId' | 'occurredAt'
>;

export async function writeHistory(tx: Tx, actor: ActorContext, values: HistoryValues): Promise<string> {
  const [row] = await tx
    .insert(ticketHistory)
    .values({
      ...values,
      businessId: actor.businessId,
      actorType: actorTypeOf(actor),
      actorUserId: actor.userId,
    })
    .returning({ id: ticketHistory.id });
  if (!row) throw new Error('Insert returned no row');
  return row.id;
}

export async function initialStageId(actor: ActorContext, serviceTypeId: string): Promise<string> {
  const [stage] = await withActor(actor, (tx) =>
    tx
      .select({ id: workflowStages.id })
      .from(workflowStages)
      .where(
        and(
          eq(workflowStages.businessId, actor.businessId),
          eq(workflowStages.serviceTypeId, serviceTypeId),
          eq(workflowStages.isInitial, true),
        ),
      ),
  );
  if (!stage) throw new NotFoundError();
  return stage.id;
}

export async function recordCreated(actor: ActorContext, ticketId: string, stageId: string): Promise<void> {
  await withActor(actor, (tx) => writeHistory(tx, actor, { ticketId, event: 'created', toStageId: stageId }));
}

export async function recordAssigned(
  actor: ActorContext,
  ticketId: string,
  technicianId: string | null,
): Promise<void> {
  await withActor(actor, (tx) =>
    writeHistory(tx, actor, { ticketId, event: 'assigned', data: { technicianId } }),
  );
}

export interface Stage {
  id: string;
  serviceTypeId: string;
  key: string;
  name: string;
  position: number;
  /** True for dead ends such as "Cancelled", which are not a step on the way to handover. */
  closesOnEnter: boolean;
}

/** All stages of the business in display order, for the progress track. */
export async function listStages(actor: ActorContext): Promise<Stage[]> {
  return withActor(actor, (tx) =>
    tx
      .select({
        id: workflowStages.id,
        serviceTypeId: workflowStages.serviceTypeId,
        key: workflowStages.key,
        name: workflowStages.name,
        position: workflowStages.position,
        closesOnEnter: workflowStages.closesOnEnter,
      })
      .from(workflowStages)
      .where(eq(workflowStages.businessId, actor.businessId))
      .orderBy(asc(workflowStages.position)),
  );
}

export interface HistoryEntry {
  id: string;
  event: (typeof ticketHistory.$inferSelect)['event'];
  stageName: string | null;
  reason: string | null;
  data: unknown;
  actorUserId: string | null;
  occurredAt: Date;
}

export async function listHistory(actor: ActorContext, ticketId: string): Promise<HistoryEntry[]> {
  return withActor(actor, (tx) =>
    tx
      .select({
        id: ticketHistory.id,
        event: ticketHistory.event,
        stageName: workflowStages.name,
        reason: ticketHistory.reason,
        data: ticketHistory.data,
        actorUserId: ticketHistory.actorUserId,
        occurredAt: ticketHistory.occurredAt,
      })
      .from(ticketHistory)
      .leftJoin(workflowStages, eq(workflowStages.id, ticketHistory.toStageId))
      .where(and(eq(ticketHistory.businessId, actor.businessId), eq(ticketHistory.ticketId, ticketId)))
      .orderBy(asc(ticketHistory.occurredAt)),
  );
}

/**
 * The ticket's stage and when it last entered it. Work recorded before that moment belongs to an earlier
 * round (PLAN §7.3).
 */
export async function getCurrentStep(
  actor: ActorContext,
  ticketId: string,
): Promise<{ stageKey: string; enteredAt: Date }> {
  return withActor(actor, async (tx) => {
    const [row] = await tx
      .select({ stageKey: workflowStages.key, enteredAt: ticketHistory.occurredAt })
      .from(tickets)
      .innerJoin(workflowStages, eq(workflowStages.id, tickets.stageId))
      .innerJoin(
        ticketHistory,
        and(
          eq(ticketHistory.ticketId, tickets.id),
          eq(ticketHistory.toStageId, tickets.stageId),
          inArray(ticketHistory.event, ['created', 'stage_changed']),
        ),
      )
      .where(and(eq(tickets.id, ticketId), eq(tickets.businessId, actor.businessId)))
      .orderBy(desc(ticketHistory.occurredAt))
      .limit(1);
    if (!row) throw new NotFoundError();
    return row;
  });
}

/** When each ticket entered the step it is at now, for "waiting 3 days" on lists (M27). */
export async function enteredStepAt(actor: ActorContext, ticketIds: string[]): Promise<Map<string, Date>> {
  if (ticketIds.length === 0) return new Map();
  const rows = await withActor(actor, (tx) =>
    tx
      .select({ ticketId: tickets.id, enteredAt: max(ticketHistory.occurredAt) })
      .from(tickets)
      .innerJoin(
        ticketHistory,
        and(
          eq(ticketHistory.ticketId, tickets.id),
          eq(ticketHistory.businessId, tickets.businessId),
          eq(ticketHistory.toStageId, tickets.stageId),
          inArray(ticketHistory.event, ['created', 'stage_changed']),
        ),
      )
      .where(and(eq(tickets.businessId, actor.businessId), inArray(tickets.id, ticketIds)))
      .groupBy(tickets.id),
  );
  return new Map(rows.flatMap((r) => (r.enteredAt ? [[r.ticketId, r.enteredAt] as const] : [])));
}
