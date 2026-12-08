import { sql } from 'drizzle-orm';
import { bigint, char, check, jsonb, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, deletedAt, id, updatedAt } from './columns';

export const businesses = pgTable(
  'businesses',
  {
    id: id(),
    name: text('name').notNull(),
    slug: text('slug').notNull().unique(),
    ticketPrefix: text('ticket_prefix').notNull().default('QZ'),
    timezone: text('timezone').notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    defaultCountry: char('default_country', { length: 2 }).notNull(),
    settings: jsonb('settings').notNull().default({}),
    branding: jsonb('branding').notNull().default({}),
    featureFlags: jsonb('feature_flags').notNull().default({}),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: deletedAt(),
  },
  (t) => [check('businesses_ticket_prefix_format', sql`${t.ticketPrefix} ~ '^[A-Z]{1,5}$'`)],
);

export const businessCounters = pgTable(
  'business_counters',
  {
    businessId: uuid('business_id')
      .notNull()
      .references(() => businesses.id),
    key: text('key').notNull(),
    value: bigint('value', { mode: 'number' }).notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.businessId, t.key] })],
);
