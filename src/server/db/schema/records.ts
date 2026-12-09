import { sql } from 'drizzle-orm';
import {
  bigint,
  char,
  check,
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
import { tickets } from './tickets';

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
    supersedesId: uuid('supersedes_id'),
    createdAt: createdAt(),
    createdBy: createdBy(),
  },
  (t) => [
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
