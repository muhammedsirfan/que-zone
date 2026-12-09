import { and, eq, inArray, isNull } from 'drizzle-orm';
import { tickets, workflowStages } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { NotFoundError } from '@/server/lib/errors';
import type { ActorContext } from '@/server/services/permissions';

export interface EditWindow {
  /** Item details and custom field values may change: open and before the Repair step (PLAN Q61). */
  edit: boolean;
  /** Items may be removed: open and before the Estimate step. */
  remove: boolean;
}

/** Whether the ticket's current step comes before the step with `key`. No such step: always before. */
const before = (position: number, stops: Map<string, number>, key: string) =>
  position < (stops.get(key) ?? Number.POSITIVE_INFINITY);

/**
 * What may still change on a ticket. The order comes from the step positions, so renamed or reordered
 * steps keep working. Call it inside the transaction that locked the ticket to make the answer stick.
 */
export async function editWindow(actor: ActorContext, ticketId: string): Promise<EditWindow> {
  return withActor(actor, async (tx) => {
    const [ticket] = await tx
      .select({
        serviceTypeId: tickets.serviceTypeId,
        closedAt: tickets.closedAt,
        position: workflowStages.position,
      })
      .from(tickets)
      .innerJoin(workflowStages, eq(workflowStages.id, tickets.stageId))
      .where(
        and(eq(tickets.id, ticketId), eq(tickets.businessId, actor.businessId), isNull(tickets.deletedAt)),
      );
    if (!ticket) throw new NotFoundError();
    if (ticket.closedAt) return { edit: false, remove: false };
    const rows = await tx
      .select({ key: workflowStages.key, position: workflowStages.position })
      .from(workflowStages)
      .where(
        and(
          eq(workflowStages.serviceTypeId, ticket.serviceTypeId),
          inArray(workflowStages.key, ['estimate', 'repair']),
        ),
      );
    const stops = new Map(rows.map((r) => [r.key, r.position]));
    return {
      edit: before(ticket.position, stops, 'repair'),
      remove: before(ticket.position, stops, 'estimate'),
    };
  });
}
