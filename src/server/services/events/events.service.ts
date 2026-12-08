import { events } from '@/server/db/schema';
import type { Tx } from '@/server/db/with-actor';
import { actorTypeOf, type ActorContext } from '@/server/services/permissions';

/**
 * Stores a domain event in the caller's transaction (outbox, PLAN D13). Payloads carry ids only, never
 * personal data. No RETURNING (see audit). The dispatcher arrives in milestone M4.
 */
export async function emit(
  tx: Tx,
  actor: ActorContext,
  type: string,
  aggregateType: string,
  aggregateId: string,
  payload: Record<string, string>,
): Promise<void> {
  await tx.insert(events).values({
    businessId: actor.businessId,
    type,
    aggregateType,
    aggregateId,
    payload,
    actorType: actorTypeOf(actor),
    actorUserId: actor.userId,
  });
}
