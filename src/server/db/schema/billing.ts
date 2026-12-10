import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import {
  INVOICE_STATUSES,
  LEDGER_KINDS,
  SUBSCRIPTION_EVENT_TYPES,
  SUBSCRIPTION_STATUSES,
  VOICE_BILLING_MODES,
} from '../../../shared/domain/enums';
import { businessId } from './business-id';
import { createdAt, id, updatedAt } from './columns';
import { actorType } from './enums';
import { planBands, plans } from './platform';
import { callSessions } from './voice';

const oneOf = (column: string, values: readonly string[]) =>
  sql.raw(`${column} in (${values.map((v) => `'${v}'`).join(', ')})`);
const money = (name: string) => bigint(name, { mode: 'number' });

/**
 * One per business (spec §6.5). Staff may read their own; only `services/billing` writes (Q102).
 */
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: id(),
    businessId: businessId(),
    planId: uuid('plan_id')
      .notNull()
      .references(() => plans.id),
    bandId: uuid('band_id')
      .notNull()
      .references(() => planBands.id),
    status: text('status').notNull(),
    trialEndsAt: timestamp('trial_ends_at', { withTimezone: true }),
    currentPeriodStart: date('current_period_start').notNull(),
    currentPeriodEnd: date('current_period_end').notNull(),
    voiceBillingMode: text('voice_billing_mode').notNull().default('prepaid'),
    voiceRateMinorPerMin: integer('voice_rate_minor_per_min').notNull().default(100),
    lowBalanceThresholdMinor: money('low_balance_threshold_minor').notNull().default(5000),
    autoBlock: boolean('auto_block').notNull().default(true),
    usageCapMinor: money('usage_cap_minor'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('subscriptions_one_per_business').on(t.businessId),
    check('subscriptions_status', oneOf('status', SUBSCRIPTION_STATUSES)),
    check('subscriptions_voice_mode', oneOf('voice_billing_mode', VOICE_BILLING_MODES)),
    check('subscriptions_rate', sql`${t.voiceRateMinorPerMin} >= 0`),
  ],
);

/** Append-only history of a subscription; MRR history and growth come from here. */
export const subscriptionEvents = pgTable(
  'subscription_events',
  {
    id: id(),
    businessId: businessId(),
    type: text('type').notNull(),
    fromPlanId: uuid('from_plan_id').references(() => plans.id),
    toPlanId: uuid('to_plan_id').references(() => plans.id),
    fromBandId: uuid('from_band_id').references(() => planBands.id),
    toBandId: uuid('to_band_id').references(() => planBands.id),
    monthlyPriceMinor: money('monthly_price_minor').notNull().default(0),
    actorType: actorType('actor_type').notNull(),
    actorUserId: uuid('actor_user_id'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('subscription_events_business').on(t.businessId, t.occurredAt),
    check('subscription_events_type', oneOf('type', SUBSCRIPTION_EVENT_TYPES)),
  ],
);

/** The voice balance. Changed only together with a ledger row, under a row lock (Q107). */
export const voiceWallets = pgTable('voice_wallets', {
  businessId: businessId().primaryKey(),
  balanceMinor: money('balance_minor').notNull().default(0),
  updatedAt: updatedAt(),
});

/** Append-only. `amount_minor` is signed: top-ups positive, charges negative. */
export const walletLedger = pgTable(
  'wallet_ledger',
  {
    id: id(),
    businessId: businessId(),
    kind: text('kind').notNull(),
    amountMinor: money('amount_minor').notNull(),
    balanceAfterMinor: money('balance_after_minor').notNull(),
    /** The call it charged (M21). */
    callSessionId: uuid('call_session_id'),
    paymentRef: text('payment_ref'),
    note: text('note'),
    actorType: actorType('actor_type').notNull(),
    actorUserId: uuid('actor_user_id'),
    createdAt: createdAt(),
  },
  (t) => [
    index('wallet_ledger_business').on(t.businessId, t.createdAt),
    check('wallet_ledger_kind', oneOf('kind', LEDGER_KINDS)),
    foreignKey({
      name: 'wallet_ledger_call_same_business',
      columns: [t.callSessionId, t.businessId],
      foreignColumns: [callSessions.id, callSessions.businessId],
    }),
  ],
);

export const invoices = pgTable(
  'invoices',
  {
    id: id(),
    businessId: businessId(),
    periodStart: date('period_start').notNull(),
    periodEnd: date('period_end').notNull(),
    subscriptionMinor: money('subscription_minor').notNull(),
    voiceUsageMinor: money('voice_usage_minor').notNull().default(0),
    totalMinor: money('total_minor').notNull(),
    currency: text('currency').notNull().default('AED'),
    status: text('status').notNull().default('open'),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    paidAt: timestamp('paid_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index('invoices_business').on(t.businessId, t.periodStart),
    check('invoices_status', oneOf('status', INVOICE_STATUSES)),
  ],
);
