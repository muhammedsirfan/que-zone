import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';
import { createdAt, id, updatedAt } from './columns';
import { customFieldType } from './enums';

/**
 * Global platform data (PLAN D6 allow-list): no `business_id`. Signed-in staff may read the catalog;
 * only the platform service writes it, through `withSystem` (spec §17, Q92 to Q99).
 */
export const businessTypes = pgTable(
  'business_types',
  {
    id: id(),
    key: text('key').notNull().unique(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    /** Only the words that differ from the product defaults (`Partial<Vocabulary>`). */
    vocabulary: jsonb('vocabulary').notNull().default({}),
    itemIdentifierLabel: text('item_identifier_label').notNull(),
    /** The one service type a company of this type starts with (Q98). */
    serviceKey: text('service_key').notNull(),
    serviceName: text('service_name').notNull(),
    labelWidthMm: numeric('label_width_mm', { precision: 6, scale: 2, mode: 'number' }).notNull(),
    labelHeightMm: numeric('label_height_mm', { precision: 6, scale: 2, mode: 'number' }).notNull(),
    isActive: boolean('is_active').notNull().default(true),
    position: integer('position').notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    check('business_types_key_format', sql`${t.key} ~ '^[a-z][a-z0-9_]{1,40}$'`),
    check(
      'business_types_label_size',
      sql`${t.labelWidthMm} between 10 and 200 and ${t.labelHeightMm} between 10 and 200`,
    ),
  ],
);

export const businessTypeFields = pgTable(
  'business_type_fields',
  {
    id: id(),
    businessTypeId: uuid('business_type_id')
      .notNull()
      .references(() => businessTypes.id),
    key: text('key').notNull(),
    label: text('label').notNull(),
    type: customFieldType('type').notNull(),
    options: jsonb('options').notNull().default([]),
    isRequired: boolean('is_required').notNull().default(false),
    isPublic: boolean('is_public').notNull().default(false),
    position: integer('position').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('business_type_fields_key').on(t.businessTypeId, t.key),
    index('business_type_fields_type').on(t.businessTypeId),
  ],
);

/**
 * What the platform owner changed (Q96). `audit_log` needs a business; platform data has none. No app role
 * may read or write it; the platform service writes it through `withSystem`.
 */
export const platformAuditLog = pgTable(
  'platform_audit_log',
  {
    id: id(),
    actorUserId: uuid('actor_user_id').notNull(),
    action: text('action').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: uuid('entity_id'),
    before: jsonb('before'),
    after: jsonb('after'),
    createdAt: createdAt(),
  },
  (t) => [index('platform_audit_log_entity').on(t.entityType, t.entityId)],
);

/** Plans the platform sells (spec §6.5). Global; prices live on the bands. */
export const plans = pgTable('plans', {
  id: id(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  /** `PlanFeaturesSchema`: `{ chat, voice, phone, reportsExport }`. */
  features: jsonb('features').notNull().default({}),
  /** AI chats a month in the price (M34); more are taken from credits at `chat_price_minor`. */
  includedChats: integer('included_chats').notNull().default(0),
  /** AI voice minutes a month in the price (M34); more are charged at the subscription's voice rate. */
  includedVoiceMinutes: integer('included_voice_minutes').notNull().default(0),
  chatPriceMinor: integer('chat_price_minor').notNull().default(25),
  voiceBillingModes: text('voice_billing_modes')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  position: integer('position').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** A price for a range of staff, inclusive. Bands of one plan may not overlap (checked in the service). */
export const planBands = pgTable(
  'plan_bands',
  {
    id: id(),
    planId: uuid('plan_id')
      .notNull()
      .references(() => plans.id),
    minStaff: integer('min_staff').notNull(),
    maxStaff: integer('max_staff').notNull(),
    monthlyPriceMinor: bigint('monthly_price_minor', { mode: 'number' }).notNull(),
    currency: char('currency', { length: 3 }).notNull().default('AED'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('plan_bands_plan').on(t.planId),
    check('plan_bands_range', sql`${t.minStaff} >= 1 and ${t.maxStaff} >= ${t.minStaff}`),
    check('plan_bands_price', sql`${t.monthlyPriceMinor} >= 0`),
  ],
);
