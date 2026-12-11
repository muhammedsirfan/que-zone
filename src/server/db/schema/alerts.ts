import { sql } from 'drizzle-orm';
import { check, foreignKey, index, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { memberships } from './access';
import { businessId } from './business-id';
import { createdAt, id } from './columns';
import { tickets } from './tickets';

/**
 * Something a customer did that staff should see in the bell (Q160): an estimate approved or declined on the
 * status page, a call-back request, a message. One row per event; staff see a row only for a ticket they can
 * read. Written by the event handler only; holds no personal data (names are read from the ticket).
 */
export const staffAlerts = pgTable(
  'staff_alerts',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    kind: text('kind').notNull(),
    /** The event that caused it: a second delivery of the same event adds nothing. */
    eventId: uuid('event_id').notNull().unique('staff_alerts_event'),
    createdAt: createdAt(),
  },
  (t) => [
    index('staff_alerts_recent').on(t.businessId, t.createdAt),
    check(
      'staff_alerts_kind',
      sql`${t.kind} in ('estimate_approved', 'estimate_rejected', 'callback', 'message')`,
    ),
    foreignKey({
      name: 'staff_alerts_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
  ],
);

/** When each staff member last opened the bell: alerts after it count as new (Q160). */
export const staffAlertSeen = pgTable(
  'staff_alert_seen',
  {
    businessId: businessId(),
    userId: uuid('user_id').notNull(),
    seenAt: timestamp('seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: 'staff_alert_seen_pk', columns: [t.businessId, t.userId] }),
    foreignKey({
      name: 'staff_alert_seen_member',
      columns: [t.businessId, t.userId],
      foreignColumns: [memberships.businessId, memberships.userId],
    }).onDelete('cascade'),
  ],
);
