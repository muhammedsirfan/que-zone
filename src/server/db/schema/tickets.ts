import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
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
import { authUsers } from 'drizzle-orm/supabase';
import { memberships } from './access';
import { businessId } from './business-id';
import { createdAt, createdBy, deletedAt, id, updatedAt } from './columns';
import { serviceTypes, workflowStages } from './config';
import { holdReason, photoKind, preferredLanguage, ticketPriority, ticketResolution } from './enums';

export const customers = pgTable(
  'customers',
  {
    id: id(),
    businessId: businessId(),
    fullName: text('full_name').notNull(),
    phoneE164: text('phone_e164').notNull(),
    email: text('email'),
    preferredLanguage: preferredLanguage('preferred_language').notNull().default('en'),
    recordingConsent: boolean('recording_consent').notNull().default(false),
    recordingConsentAt: timestamp('recording_consent_at', { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    createdBy: createdBy(),
    deletedAt: deletedAt(),
  },
  (t) => [
    unique('customers_id_business').on(t.id, t.businessId),
    uniqueIndex('customers_business_phone')
      .on(t.businessId, t.phoneE164)
      .where(sql`deleted_at is null`),
    index('customers_business_name').on(t.businessId, sql`lower(${t.fullName})`),
    check('customers_phone_e164', sql`${t.phoneE164} ~ '^\\+[1-9][0-9]{6,14}$'`),
  ],
);

export const tickets = pgTable(
  'tickets',
  {
    id: id(),
    businessId: businessId(),
    seq: bigint('seq', { mode: 'number' }).notNull(),
    ticketNumber: text('ticket_number').notNull(),
    customerId: uuid('customer_id').notNull(),
    serviceTypeId: uuid('service_type_id').notNull(),
    stageId: uuid('stage_id').notNull(),
    priority: ticketPriority('priority').notNull().default('normal'),
    itemType: text('item_type').notNull(),
    itemBrand: text('item_brand'),
    itemModel: text('item_model'),
    itemIdentifier: text('item_identifier'),
    itemConditionNotes: text('item_condition_notes'),
    problemDescription: text('problem_description').notNull(),
    expectedDate: date('expected_date', { mode: 'string' }),
    assignedTechnicianId: uuid('assigned_technician_id'),
    onHold: boolean('on_hold').notNull().default(false),
    holdReason: holdReason('hold_reason'),
    holdNote: text('hold_note'),
    holdSince: timestamp('hold_since', { withTimezone: true }),
    resolution: ticketResolution('resolution'),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    qrTokenVersion: integer('qr_token_version').notNull().default(1),
    qrRevokedAt: timestamp('qr_revoked_at', { withTimezone: true }),
    /** The customer's tracking link (M18). Raising the version switches the old link off. */
    trackingVersion: integer('tracking_version').notNull().default(1),
    trackingRevokedAt: timestamp('tracking_revoked_at', { withTimezone: true }),
    customFields: jsonb('custom_fields').notNull().default({}),
    version: integer('version').notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    createdBy: createdBy(),
    deletedAt: deletedAt(),
  },
  (t) => [
    unique('tickets_id_business').on(t.id, t.businessId),
    unique('tickets_business_number').on(t.businessId, t.ticketNumber),
    unique('tickets_business_seq').on(t.businessId, t.seq),
    index('tickets_open_by_stage')
      .on(t.businessId, t.stageId)
      .where(sql`closed_at is null and deleted_at is null`),
    index('tickets_technician').on(t.businessId, t.assignedTechnicianId),
    index('tickets_customer').on(t.businessId, t.customerId),
    index('tickets_created').on(t.businessId, t.createdAt.desc(), t.id),
    index('tickets_open_expected')
      .on(t.businessId, t.expectedDate)
      .where(sql`closed_at is null`),
    foreignKey({
      name: 'tickets_customer_same_business',
      columns: [t.customerId, t.businessId],
      foreignColumns: [customers.id, customers.businessId],
    }),
    foreignKey({
      name: 'tickets_type_same_business',
      columns: [t.serviceTypeId, t.businessId],
      foreignColumns: [serviceTypes.id, serviceTypes.businessId],
    }),
    foreignKey({
      name: 'tickets_stage_same_type',
      columns: [t.stageId, t.serviceTypeId],
      foreignColumns: [workflowStages.id, workflowStages.serviceTypeId],
    }),
    // Only a member of the same business can be assigned.
    foreignKey({
      name: 'tickets_technician_same_business',
      columns: [t.businessId, t.assignedTechnicianId],
      foreignColumns: [memberships.businessId, memberships.userId],
    }),
  ],
);

/**
 * The things a ticket covers (M15). `tickets.item_*` and `problem_description` mirror the first live item
 * and are deprecated. Editable until the ticket reaches Repair (PLAN Q61); removal is a soft delete.
 */
export const ticketItems = pgTable(
  'ticket_items',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    position: integer('position').notNull(),
    itemType: text('item_type').notNull(),
    brand: text('brand'),
    model: text('model'),
    identifier: text('identifier'),
    accessories: text('accessories')
      .array()
      .notNull()
      .default(sql`'{}'::text[]`),
    conditionNotes: text('condition_notes'),
    problem: text('problem'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    createdBy: createdBy(),
    deletedAt: deletedAt(),
  },
  (t) => [
    unique('ticket_items_id_business').on(t.id, t.businessId),
    unique('ticket_items_id_ticket_business').on(t.id, t.ticketId, t.businessId),
    index('ticket_items_ticket').on(t.businessId, t.ticketId, t.position),
    index('ticket_items_identifier').on(t.businessId, sql`upper(${t.identifier})`),
    foreignKey({
      name: 'ticket_items_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
  ],
);

export const ticketPhotos = pgTable(
  'ticket_photos',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    kind: photoKind('kind').notNull(),
    storagePath: text('storage_path').notNull().unique(),
    contentType: text('content_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    width: integer('width'),
    height: integer('height'),
    caption: text('caption'),
    createdAt: createdAt(),
    createdBy: createdBy(),
    deletedAt: deletedAt(),
  },
  (t) => [
    index('ticket_photos_ticket').on(t.businessId, t.ticketId),
    foreignKey({
      name: 'ticket_photos_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
  ],
);

/** A customer asks to be called back (M18 tracking page; M20 voice). Staff mark it done. */
export const callbackRequests = pgTable(
  'callback_requests',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    customerId: uuid('customer_id').notNull(),
    source: text('source').notNull(),
    /** `callback`: call the customer back; `message`: a message to the shop, its text in `note` (M38, Q155). */
    kind: text('kind').notNull().default('callback'),
    preferredTime: text('preferred_time'),
    note: text('note'),
    status: text('status').notNull().default('open'),
    doneBy: uuid('done_by').references(() => authUsers.id),
    doneAt: timestamp('done_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('callback_requests_ticket').on(t.businessId, t.ticketId),
    index('callback_requests_open')
      .on(t.businessId, t.createdAt)
      .where(sql`status = 'open'`),
    check('callback_requests_source', sql`${t.source} in ('voice', 'tracking')`),
    check('callback_requests_status', sql`${t.status} in ('open', 'done')`),
    check('callback_requests_kind', sql`${t.kind} in ('callback', 'message')`),
    foreignKey({
      name: 'callback_requests_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
    foreignKey({
      name: 'callback_requests_customer_same_business',
      columns: [t.customerId, t.businessId],
      foreignColumns: [customers.id, customers.businessId],
    }),
  ],
);
