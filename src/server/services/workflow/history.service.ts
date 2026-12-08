import { and, eq } from 'drizzle-orm';
import { ticketHistory, workflowStages } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { NotFoundError } from '@/server/lib/errors';
import { actorTypeOf, type ActorContext } from '@/server/services/permissions';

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
  await withActor(actor, async (tx) => {
    await tx.insert(ticketHistory).values({
      businessId: actor.businessId,
      ticketId,
      event: 'created',
      toStageId: stageId,
      actorType: actorTypeOf(actor),
      actorUserId: actor.userId,
    });
  });
}
