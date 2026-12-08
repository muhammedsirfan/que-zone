import { auditLog } from '@/server/db/schema';
import type { Tx } from '@/server/db/with-actor';
import { actorTypeOf, type ActorContext } from '@/server/services/permissions';
import { redactForAudit } from './redact-audit';

/**
 * Writes one audit row in the caller's transaction. No RETURNING: most actors may write the log but not
 * read it.
 */
export async function record(
  tx: Tx,
  actor: ActorContext,
  action: string,
  entityType: string,
  entityId: string,
  before?: Record<string, unknown>,
  after?: Record<string, unknown>,
): Promise<void> {
  await tx.insert(auditLog).values({
    businessId: actor.businessId,
    actorType: actorTypeOf(actor),
    actorUserId: actor.userId,
    action,
    entityType,
    entityId,
    before: before ? redactForAudit(before) : null,
    after: after ? redactForAudit(after) : null,
    requestId: actor.requestId,
  });
}
