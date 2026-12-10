import { sql } from 'drizzle-orm';
import {
  bigint,
  boolean,
  char,
  check,
  integer,
  numeric,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { businessId } from './business-id';
import { createdAt, createdBy, id } from './columns';
import { approvalDecision, testOutcome } from './enums';
import { ticketItems, tickets } from './tickets';

/** Stage records are append-only (PLAN D12): a correction is a new row that supersedes the old one. */
export const inspections = pgTable(
  'inspections',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    findings: text('findings').notNull(),
    supersedesId: uuid('supersedes_id'),
    createdAt: createdAt(),
    createdBy: createdBy(),
  },
  (t) => [
    unique('inspections_id_ticket_business').on(t.id, t.ticketId, t.businessId),
    index('inspections_ticket').on(t.businessId, t.ticketId),
    // A row can be corrected once; later corrections supersede the newest row.
    uniqueIndex('inspections_one_correction')
      .on(t.supersedesId)
      .where(sql`supersedes_id is not null`),
    foreignKey({
      name: 'inspections_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
    foreignKey({
      name: 'inspections_supersedes_same_ticket',
      columns: [t.supersedesId, t.ticketId, t.businessId],
      foreignColumns: [t.id, t.ticketId, t.businessId],
    }),
  ],
);

export const estimates = pgTable(
  'estimates',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    amountMinor: bigint('amount_minor', { mode: 'number' }).notNull(),
    currency: char('currency', { length: 3 }).notNull(),
    /** M17: before tax. `amountMinor` stays the total (subtotal + tax). */
    subtotalMinor: bigint('subtotal_minor', { mode: 'number' }).notNull().default(0),
    /** Basis points (500 = 5%), copied from the business settings when the estimate is made. */
    taxRateBp: integer('tax_rate_bp').notNull().default(0),
    taxMinor: bigint('tax_minor', { mode: 'number' }).notNull().default(0),
    notes: text('notes'),
    supersedesId: uuid('supersedes_id'),
    createdAt: createdAt(),
    createdBy: createdBy(),
  },
  (t) => [
    unique('estimates_id_ticket_business').on(t.id, t.ticketId, t.businessId),
    index('estimates_ticket').on(t.businessId, t.ticketId),
    // A row can be corrected once; later corrections supersede the newest row.
    uniqueIndex('estimates_one_correction')
      .on(t.supersedesId)
      .where(sql`supersedes_id is not null`),
    foreignKey({
      name: 'estimates_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
    foreignKey({
      name: 'estimates_supersedes_same_ticket',
      columns: [t.supersedesId, t.ticketId, t.businessId],
      foreignColumns: [t.id, t.ticketId, t.businessId],
    }),
    check('estimates_amount_positive', sql`${t.amountMinor} >= 0`),
    check('estimates_total_adds_up', sql`${t.amountMinor} = ${t.subtotalMinor} + ${t.taxMinor}`),
  ],
);

/** The lines of one estimate version (M17). Append-only: a changed price is a new estimate with new lines. */
export const estimateLines = pgTable(
  'estimate_lines',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    estimateId: uuid('estimate_id').notNull(),
    position: integer('position').notNull(),
    kind: text('kind').notNull(),
    description: text('description').notNull(),
    quantity: numeric('quantity', { precision: 10, scale: 2 }).notNull(),
    unitPriceMinor: bigint('unit_price_minor', { mode: 'number' }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index('estimate_lines_estimate').on(t.businessId, t.estimateId, t.position),
    foreignKey({
      name: 'estimate_lines_estimate_same_ticket',
      columns: [t.estimateId, t.ticketId, t.businessId],
      foreignColumns: [estimates.id, estimates.ticketId, estimates.businessId],
    }),
    check('estimate_lines_kind', sql`${t.kind} in ('part', 'labour', 'other')`),
    check('estimate_lines_quantity_positive', sql`${t.quantity} > 0`),
    check('estimate_lines_price_not_negative', sql`${t.unitPriceMinor} >= 0`),
  ],
);

/**
 * Which items were handed back (M17, Q84). Append-only: unticking is a new row with `checked = false`; an
 * item counts as ticked when its newest row since the ticket entered Handover says so.
 */
export const handoverItemChecks = pgTable(
  'handover_item_checks',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    itemId: uuid('item_id').notNull(),
    method: text('method').notNull(),
    checked: boolean('checked').notNull().default(true),
    createdAt: createdAt(),
    createdBy: createdBy(),
  },
  (t) => [
    index('handover_item_checks_ticket').on(t.businessId, t.ticketId, t.createdAt),
    foreignKey({
      name: 'handover_item_checks_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
    foreignKey({
      name: 'handover_item_checks_item_same_ticket',
      columns: [t.itemId, t.ticketId, t.businessId],
      foreignColumns: [ticketItems.id, ticketItems.ticketId, ticketItems.businessId],
    }),
    check('handover_item_checks_method', sql`${t.method} in ('scan', 'manual')`),
  ],
);

export const approvals = pgTable(
  'approvals',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    estimateId: uuid('estimate_id').notNull(),
    decision: approvalDecision('decision').notNull(),
    decidedByName: text('decided_by_name').notNull(),
    decidedAt: timestamp('decided_at', { withTimezone: true }).notNull(),
    channel: text('channel').notNull().default('in_person'),
    supersedesId: uuid('supersedes_id'),
    createdAt: createdAt(),
    createdBy: createdBy(),
  },
  (t) => [
    check('approvals_channel', sql`${t.channel} in ('in_person', 'phone', 'tracking_link', 'voice_agent')`),
    unique('approvals_id_ticket_business').on(t.id, t.ticketId, t.businessId),
    index('approvals_ticket').on(t.businessId, t.ticketId),
    // A row can be corrected once; later corrections supersede the newest row.
    uniqueIndex('approvals_one_correction')
      .on(t.supersedesId)
      .where(sql`supersedes_id is not null`),
    foreignKey({
      name: 'approvals_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
    foreignKey({
      name: 'approvals_supersedes_same_ticket',
      columns: [t.supersedesId, t.ticketId, t.businessId],
      foreignColumns: [t.id, t.ticketId, t.businessId],
    }),
    // The estimate must belong to the same ticket and business.
    foreignKey({
      name: 'approvals_estimate_same_ticket',
      columns: [t.estimateId, t.ticketId, t.businessId],
      foreignColumns: [estimates.id, estimates.ticketId, estimates.businessId],
    }),
  ],
);

export const repairEntries = pgTable(
  'repair_entries',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    notes: text('notes').notNull(),
    supersedesId: uuid('supersedes_id'),
    createdAt: createdAt(),
    createdBy: createdBy(),
  },
  (t) => [
    unique('repair_entries_id_ticket_business').on(t.id, t.ticketId, t.businessId),
    index('repair_entries_ticket').on(t.businessId, t.ticketId),
    // A row can be corrected once; later corrections supersede the newest row.
    uniqueIndex('repair_entries_one_correction')
      .on(t.supersedesId)
      .where(sql`supersedes_id is not null`),
    foreignKey({
      name: 'repair_entries_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
    foreignKey({
      name: 'repair_entries_supersedes_same_ticket',
      columns: [t.supersedesId, t.ticketId, t.businessId],
      foreignColumns: [t.id, t.ticketId, t.businessId],
    }),
  ],
);

export const testResults = pgTable(
  'test_results',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    outcome: testOutcome('outcome').notNull(),
    notes: text('notes'),
    supersedesId: uuid('supersedes_id'),
    createdAt: createdAt(),
    createdBy: createdBy(),
  },
  (t) => [
    unique('test_results_id_ticket_business').on(t.id, t.ticketId, t.businessId),
    index('test_results_ticket').on(t.businessId, t.ticketId),
    // A row can be corrected once; later corrections supersede the newest row.
    uniqueIndex('test_results_one_correction')
      .on(t.supersedesId)
      .where(sql`supersedes_id is not null`),
    foreignKey({
      name: 'test_results_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
    foreignKey({
      name: 'test_results_supersedes_same_ticket',
      columns: [t.supersedesId, t.ticketId, t.businessId],
      foreignColumns: [t.id, t.ticketId, t.businessId],
    }),
  ],
);

export const handovers = pgTable(
  'handovers',
  {
    id: id(),
    businessId: businessId(),
    ticketId: uuid('ticket_id').notNull(),
    collectedByName: text('collected_by_name').notNull(),
    collectedAt: timestamp('collected_at', { withTimezone: true }).notNull(),
    notes: text('notes'),
    supersedesId: uuid('supersedes_id'),
    createdAt: createdAt(),
    createdBy: createdBy(),
  },
  (t) => [
    unique('handovers_id_ticket_business').on(t.id, t.ticketId, t.businessId),
    index('handovers_ticket').on(t.businessId, t.ticketId),
    // A row can be corrected once; later corrections supersede the newest row.
    uniqueIndex('handovers_one_correction')
      .on(t.supersedesId)
      .where(sql`supersedes_id is not null`),
    foreignKey({
      name: 'handovers_ticket_same_business',
      columns: [t.ticketId, t.businessId],
      foreignColumns: [tickets.id, tickets.businessId],
    }),
    foreignKey({
      name: 'handovers_supersedes_same_ticket',
      columns: [t.supersedesId, t.ticketId, t.businessId],
      foreignColumns: [t.id, t.ticketId, t.businessId],
    }),
  ],
);
