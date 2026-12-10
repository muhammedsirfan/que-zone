import { sql } from 'drizzle-orm';
import {
  bigint,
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
import { authUsers } from 'drizzle-orm/supabase';
import { CALL_CHANNELS, CALL_OUTCOMES, PREFERRED_LANGUAGES } from '../../../shared/domain/enums';
import { businessId } from './business-id';
import { createdAt, id } from './columns';
import { customers, tickets } from './tickets';

const oneOf = (column: string, values: readonly string[]) =>
  sql.raw(`${column} in (${values.map((v) => `'${v}'`).join(', ')})`);

/**
 * Keys a voice provider uses on the agent API (spec §6.6). Only the sha256 of the key is kept; the key is
 * shown once. Staff may read their own business's rows; only `services/voice` writes (Q110).
 */
export const agentApiKeys = pgTable(
  'agent_api_keys',
  {
    id: id(),
    businessId: businessId(),
    name: text('name').notNull(),
    keyPrefix: text('key_prefix').notNull(),
    keyHash: text('key_hash').notNull(),
    createdBy: uuid('created_by').references(() => authUsers.id),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('agent_api_keys_hash').on(t.keyHash),
    unique('agent_api_keys_id_business').on(t.id, t.businessId),
    index('agent_api_keys_business').on(t.businessId, t.createdAt),
    check('agent_api_keys_name_length', sql`char_length(${t.name}) between 1 and 60`),
  ],
);

/** One phone or web call with the voice agent. No raw phone number: the last four digits only (Q114). */
export const callSessions = pgTable(
  'call_sessions',
  {
    id: id(),
    businessId: businessId(),
    provider: text('provider').notNull(),
    externalId: text('external_id'),
    channel: text('channel').notNull(),
    language: text('language').notNull(),
    callerLast4: text('caller_last4'),
    customerId: uuid('customer_id'),
    ticketId: uuid('ticket_id'),
    verified: boolean('verified').notNull().default(false),
    apiKeyId: uuid('api_key_id'),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    durationSeconds: integer('duration_seconds'),
    outcome: text('outcome'),
    summary: text('summary'),
    costMinor: bigint('cost_minor', { mode: 'number' }),
    ledgerId: uuid('ledger_id'),
    /** Token counts the provider reported for a web call (M32), for measuring cost. Never billing input. */
    providerUsage: jsonb('provider_usage'),
    createdAt: createdAt(),
  },
  (t) => [
    unique('call_sessions_id_business').on(t.id, t.businessId),
    index('call_sessions_business').on(t.businessId, t.startedAt),
    index('call_sessions_ticket').on(t.businessId, t.ticketId),
    check('call_sessions_channel', oneOf('channel', CALL_CHANNELS)),
    check('call_sessions_language', oneOf('language', PREFERRED_LANGUAGES)),
    check('call_sessions_outcome', sql`outcome is null or ${oneOf('outcome', CALL_OUTCOMES)}`),
    check('call_sessions_last4', sql`${t.callerLast4} is null or ${t.callerLast4} ~ '^[0-9]{4}$'`),
    check('call_sessions_duration', sql`${t.durationSeconds} is null or ${t.durationSeconds} >= 0`),
    check('call_sessions_summary_length', sql`char_length(${t.summary}) <= 2000`),
    foreignKey({
      name: 'call_sessions_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
    foreignKey({
      name: 'call_sessions_key_same_business',
      columns: [t.apiKeyId, t.businessId],
      foreignColumns: [agentApiKeys.id, agentApiKeys.businessId],
    }),
    foreignKey({
      name: 'call_sessions_customer_same_business',
      columns: [t.customerId, t.businessId],
      foreignColumns: [customers.id, customers.businessId],
    }),
  ],
);

/**
 * One AI chat conversation on a customer's tracking page (M34), counted when the customer sends its first
 * message. Included in the plan's monthly chats or charged from credits. No message text is kept.
 * Staff may read their own business's rows; only `services/billing` writes.
 */
export const chatSessions = pgTable(
  'chat_sessions',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    language: text('language').notNull(),
    included: boolean('included').notNull(),
    costMinor: bigint('cost_minor', { mode: 'number' }).notNull().default(0),
    ledgerId: uuid('ledger_id'),
    createdAt: createdAt(),
  },
  (t) => [
    unique('chat_sessions_id_business').on(t.id, t.businessId),
    index('chat_sessions_business').on(t.businessId, t.createdAt),
    check('chat_sessions_language', oneOf('language', PREFERRED_LANGUAGES)),
    check('chat_sessions_cost', sql`${t.costMinor} >= 0`),
    foreignKey({
      name: 'chat_sessions_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
  ],
);
