import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { businessId } from './business-id';
import { createdAt, id } from './columns';
import { workflowStages, workflowTransitions } from './config';
import { actorType, historyEvent } from './enums';
import { customers, tickets } from './tickets';

const occurredAt = () => timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow();

export const notes = pgTable(
  'notes',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    body: text('body').notNull(),
    isInternal: boolean('is_internal').notNull().default(true),
    authorType: actorType('author_type').notNull(),
    authorUserId: uuid('author_user_id'),
    supersedesId: uuid('supersedes_id'),
    createdAt: createdAt(),
  },
  (t) => [
    unique('notes_id_ticket_business').on(t.id, t.ticketId, t.businessId),
    index('notes_ticket').on(t.businessId, t.ticketId),
    // A note can be corrected once; a later correction goes on the newer row.
    uniqueIndex('notes_one_correction')
      .on(t.supersedesId)
      .where(sql`supersedes_id is not null`),
    check('notes_body_length', sql`char_length(${t.body}) between 1 and 5000`),
    foreignKey({
      name: 'notes_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
    foreignKey({
      name: 'notes_supersedes_same_ticket',
      columns: [t.supersedesId, t.ticketId, t.businessId],
      foreignColumns: [t.id, t.ticketId, t.businessId],
    }),
  ],
);

export const ticketHistory = pgTable(
  'ticket_history',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    event: historyEvent('event').notNull(),
    fromStageId: uuid('from_stage_id'),
    toStageId: uuid('to_stage_id'),
    transitionId: uuid('transition_id'),
    reason: text('reason'),
    data: jsonb('data').notNull().default({}),
    actorType: actorType('actor_type').notNull(),
    actorUserId: uuid('actor_user_id'),
    idempotencyKey: text('idempotency_key'),
    occurredAt: occurredAt(),
  },
  (t) => [
    uniqueIndex('ticket_history_idempotency')
      .on(t.businessId, t.idempotencyKey)
      .where(sql`idempotency_key is not null`),
    index('ticket_history_ticket').on(t.businessId, t.ticketId, t.occurredAt),
    foreignKey({
      name: 'ticket_history_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
    foreignKey({
      name: 'ticket_history_from_same_business',
      columns: [t.fromStageId, t.businessId],
      foreignColumns: [workflowStages.id, workflowStages.businessId],
    }),
    foreignKey({
      name: 'ticket_history_to_same_business',
      columns: [t.toStageId, t.businessId],
      foreignColumns: [workflowStages.id, workflowStages.businessId],
    }),
    foreignKey({
      name: 'ticket_history_transition_same_business',
      columns: [t.transitionId, t.businessId],
      foreignColumns: [workflowTransitions.id, workflowTransitions.businessId],
    }),
  ],
);

export const auditLog = pgTable(
  'audit_log',
  {
    id: id(),
    businessId: businessId(),
    actorType: actorType('actor_type').notNull(),
    actorUserId: uuid('actor_user_id'),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id').notNull(),
    before: jsonb('before'),
    after: jsonb('after'),
    requestId: text('request_id'),
    occurredAt: occurredAt(),
  },
  (t) => [
    index('audit_log_entity').on(t.businessId, t.entityType, t.entityId, t.occurredAt),
    // The audit log screen, newest first (M23).
    index('audit_log_business_time').on(t.businessId, t.occurredAt),
  ],
);

export const events = pgTable(
  'events',
  {
    id: id(),
    businessId: businessId(),
    type: text('type').notNull(),
    aggregateType: text('aggregate_type').notNull(),
    aggregateId: uuid('aggregate_id').notNull(),
    payload: jsonb('payload').notNull(),
    actorType: actorType('actor_type').notNull(),
    actorUserId: uuid('actor_user_id'),
    occurredAt: occurredAt(),
    dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
  },
  (t) => [
    index('events_business').on(t.businessId, t.occurredAt),
    index('events_pending')
      .on(t.occurredAt)
      .where(sql`dispatched_at is null`),
  ],
);

export const notificationLog = pgTable(
  'notification_log',
  {
    id: id(),
    businessId: businessId(),
    channel: text('channel').notNull(),
    templateKey: text('template_key').notNull(),
    recipientCustomerId: uuid('recipient_customer_id'),
    ticketId: uuid('ticket_id'),
    /** The event that caused the message, so a re-delivered event sends nothing twice. */
    eventId: uuid('event_id'),
    status: text('status').notNull(),
    provider: text('provider').notNull(),
    payloadRedacted: jsonb('payload_redacted').notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    index('notification_log_business').on(t.businessId, t.createdAt),
    index('notification_log_event').on(t.eventId),
    check('notification_log_status', sql`${t.status} in ('logged', 'sent', 'failed')`),
    foreignKey({
      name: 'notification_log_customer_same_business',
      columns: [t.recipientCustomerId, t.businessId],
      foreignColumns: [customers.id, customers.businessId],
    }),
  ],
);
