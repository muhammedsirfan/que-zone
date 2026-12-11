import { and, count, desc, eq, gt, sql } from 'drizzle-orm';
import { customers, staffAlerts, staffAlertSeen, tickets } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { withActor } from '@/server/db/with-actor';
import { logger } from '@/server/lib/logger';
import { ForbiddenError } from '@/server/lib/errors';
import { scopeOf, type ActorContext } from '@/server/services/permissions';

export type AlertKind = 'estimate_approved' | 'estimate_rejected' | 'callback' | 'message';

export interface Alert {
  id: string;
  kind: AlertKind;
  ticketId: string;
  ticketNumber: string;
  customerName: string;
  createdAt: Date;
  /** Arrived after this person last opened the bell. */
  isNew: boolean;
}

export interface Bell {
  unread: number;
  alerts: Alert[];
}

/** The event shape read here; matches `DomainEvent` without importing the events module. */
export interface AlertEvent {
  id: string;
  type: string;
  aggregateId: string;
  businessId: string;
  actorType?: string | null;
}

const SHOWN = 20;
/** Someone who never opened the bell is not shown months of old alerts as new. */
const FIRST_LOOK_DAYS = 7;

/** Which alert an event makes, if any. An estimate decision counts only when the customer made it. */
export function alertKindFor(event: Pick<AlertEvent, 'type' | 'actorType'>): AlertKind | null {
  switch (event.type) {
    case 'callback.requested':
      return 'callback';
    case 'customer.message':
      return 'message';
    case 'estimate.approved':
      return event.actorType === 'customer' ? 'estimate_approved' : null;
    case 'estimate.rejected':
      return event.actorType === 'customer' ? 'estimate_rejected' : null;
    default:
      return null;
  }
}

/**
 * Called by the event dispatcher (Q161). One alert per event, so a retried event adds nothing. Errors are
 * logged and swallowed: a missed alert must not hold up the customer's email.
 */
export async function recordFromEvent(event: AlertEvent): Promise<void> {
  const kind = alertKindFor(event);
  if (!kind) return;
  try {
    await withSystem((tx) =>
      tx
        .insert(staffAlerts)
        .values({ businessId: event.businessId, ticketId: event.aggregateId, kind, eventId: event.id })
        .onConflictDoNothing({ target: staffAlerts.eventId }),
    );
  } catch (error) {
    logger.warn('staff alert not recorded', {
      eventId: event.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** Anyone who reads tickets, at any scope: RLS then keeps each alert to the people who can read its ticket. */
function assertReadsTickets(actor: ActorContext): void {
  if (!scopeOf(actor, 'ticket.read')) throw new ForbiddenError();
}

/** Alerts after this moment are new for the signed-in person. */
function newSince(userId: string, businessId: string) {
  return sql<Date>`coalesce(
    (select ${staffAlertSeen.seenAt} from ${staffAlertSeen}
      where ${staffAlertSeen.businessId} = ${businessId} and ${staffAlertSeen.userId} = ${userId}),
    now() - make_interval(days => ${FIRST_LOOK_DAYS})
  )`;
}

/** How many alerts arrived since the person last opened the bell. Only tickets they can read count (RLS). */
export async function unreadCount(actor: ActorContext): Promise<number> {
  if (actor.kind !== 'user' || !actor.userId) return 0;
  assertReadsTickets(actor);
  const userId = actor.userId;
  const [row] = await withActor(actor, (tx) =>
    tx
      .select({ n: count() })
      .from(staffAlerts)
      .where(
        and(
          eq(staffAlerts.businessId, actor.businessId),
          gt(staffAlerts.createdAt, newSince(userId, actor.businessId)),
        ),
      ),
  );
  return row?.n ?? 0;
}

/** The newest alerts for the bell, newest first, each marked new or not. */
export async function getBell(actor: ActorContext): Promise<Bell> {
  if (actor.kind !== 'user' || !actor.userId) return { unread: 0, alerts: [] };
  assertReadsTickets(actor);
  const userId = actor.userId;
  const rows = await withActor(actor, (tx) =>
    tx
      .select({
        id: staffAlerts.id,
        kind: staffAlerts.kind,
        ticketId: staffAlerts.ticketId,
        ticketNumber: tickets.ticketNumber,
        customerName: customers.fullName,
        createdAt: staffAlerts.createdAt,
        isNew: sql<boolean>`${staffAlerts.createdAt} > ${newSince(userId, actor.businessId)}`,
      })
      .from(staffAlerts)
      .innerJoin(tickets, eq(tickets.id, staffAlerts.ticketId))
      .innerJoin(customers, eq(customers.id, tickets.customerId))
      .where(eq(staffAlerts.businessId, actor.businessId))
      .orderBy(desc(staffAlerts.createdAt))
      .limit(SHOWN),
  );
  const alerts = rows.map((r) => ({ ...r, kind: r.kind as AlertKind, createdAt: new Date(r.createdAt) }));
  return { unread: await unreadCount(actor), alerts };
}

/** The person opened the bell: everything up to now is no longer new. */
export async function markSeen(actor: ActorContext): Promise<void> {
  if (actor.kind !== 'user' || !actor.userId) return;
  const userId = actor.userId;
  await withActor(actor, (tx) =>
    tx
      .insert(staffAlertSeen)
      .values({ businessId: actor.businessId, userId, seenAt: new Date() })
      .onConflictDoUpdate({
        target: [staffAlertSeen.businessId, staffAlertSeen.userId],
        set: { seenAt: new Date() },
      }),
  );
}
