import { integer, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

/** Global (PLAN D6): public traffic has no business. Accessed only through app.rate_limit_hit(). */
export const rateLimitBuckets = pgTable('rate_limit_buckets', {
  key: text('key').primaryKey(),
  windowStart: timestamp('window_start', { withTimezone: true }).notNull(),
  count: integer('count').notNull(),
});
