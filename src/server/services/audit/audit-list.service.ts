import { and, desc, eq, sql } from 'drizzle-orm';
import { auditLog, memberships } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { assertCan, type ActorContext } from '@/server/services/permissions';
import { AuditListSchema } from '@/shared/schemas/audit';
import type { ActorType } from '@/shared/domain/enums';

export const AUDIT_PAGE_SIZE = 50;

export interface AuditRow {
  id: string;
  occurredAt: Date;
  actorType: ActorType;
  /** The staff member's name; null for the platform, the agent, a customer or the system. */
  actorName: string | null;
  action: string;
  entityType: string;
  entityId: string;
  before: unknown;
  after: unknown;
}

/**
 * The business's audit log, newest first (Q127). Values are shown as stored, which `record` already masked.
 * `nextBefore` is the `before` value of the following page.
 */
export async function listAuditLog(
  actor: ActorContext,
  raw: unknown = {},
): Promise<{ rows: AuditRow[]; nextBefore: string | null; entityTypes: string[] }> {
  assertCan(actor, 'audit.read');
  const filter = AuditListSchema.parse(raw);
  return withActor(actor, async (tx) => {
    const rows = await tx
      .select({
        id: auditLog.id,
        occurredAt: auditLog.occurredAt,
        /** Full microsecond precision, for paging; a JS date would cut it to milliseconds. */
        cursor: sql<string>`(${auditLog.occurredAt})::text`,
        actorType: auditLog.actorType,
        actorName: memberships.displayName,
        action: auditLog.action,
        entityType: auditLog.entityType,
        entityId: auditLog.entityId,
        before: auditLog.before,
        after: auditLog.after,
      })
      .from(auditLog)
      .leftJoin(
        memberships,
        and(eq(memberships.userId, auditLog.actorUserId), eq(memberships.businessId, auditLog.businessId)),
      )
      .where(
        and(
          eq(auditLog.businessId, actor.businessId),
          filter.entity ? eq(auditLog.entityType, filter.entity) : undefined,
          filter.before ? sql`${auditLog.occurredAt} < ${filter.before}::timestamptz` : undefined,
        ),
      )
      .orderBy(desc(auditLog.occurredAt), desc(auditLog.id))
      .limit(AUDIT_PAGE_SIZE + 1);
    const kinds = await tx
      .selectDistinct({ entityType: auditLog.entityType })
      .from(auditLog)
      .where(eq(auditLog.businessId, actor.businessId))
      .orderBy(auditLog.entityType);
    const page = rows.slice(0, AUDIT_PAGE_SIZE);
    return {
      rows: page.map(({ cursor: _cursor, ...row }) => ({
        ...row,
        actorName: row.actorType === 'staff' ? row.actorName : null,
      })),
      // Rows written in the same microsecond could be split across pages; rare enough for a log screen.
      nextBefore: rows.length > AUDIT_PAGE_SIZE ? page[page.length - 1]!.cursor : null,
      entityTypes: kinds.map((k) => k.entityType),
    };
  });
}
