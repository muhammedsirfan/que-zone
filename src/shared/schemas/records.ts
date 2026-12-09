import { z } from 'zod';
import { toMinor } from '@/shared/domain/money';
import { STRINGS } from '@/shared/strings/en';
import { optionalText } from './common';

const ticketId = z.uuid();
const requiredText = (max: number) => z.string().trim().min(1, STRINGS.validation.required).max(max);

const CURRENCIES = new Set(Intl.supportedValuesOf('currency'));
const currency = z
  .string()
  .trim()
  .toUpperCase()
  .refine((code) => CURRENCIES.has(code), STRINGS.validation.currency);

/** A real calendar date and time without a zone, as `datetime-local` inputs send it. */
const localDateTime = z.iso.datetime({ local: true, precision: -1, error: STRINGS.validation.dateTime });

export const InspectionFields = z.object({ findings: requiredText(5000) });

const estimateShape = z.object({
  amount: requiredText(20),
  currency,
  notes: optionalText(2000),
});
// Zod runs this even when the currency already failed, and an unknown code would make toMinor throw.
const amountFits = (value: { amount: string; currency: string }) =>
  !CURRENCIES.has(value.currency) || toMinor(value.amount, value.currency) !== null;
const amountIssue = { path: ['amount'], message: STRINGS.validation.amount };
export const EstimateFields = estimateShape.refine(amountFits, amountIssue);

export const ApprovalFields = z.object({
  decision: z.enum(['approved', 'rejected'], { error: STRINGS.validation.required }),
  decidedByName: requiredText(200),
  /** Wall-clock time in the business time zone. */
  decidedAt: localDateTime,
});

export const RepairFields = z.object({ notes: requiredText(5000) });

export const TestFields = z.object({
  outcome: z.enum(['passed', 'failed'], { error: STRINGS.validation.required }),
  notes: optionalText(2000),
});

export const HandoverFields = z.object({
  collectedByName: requiredText(200),
  /** Wall-clock time in the business time zone. */
  collectedAt: localDateTime,
  notes: optionalText(2000),
});

/** The stage move to make together with a decision or a test result. */
const Then = z.object({
  toStageKey: z.string().min(1).max(60),
  expectedFromStageKey: z.string().min(1).max(60),
  expectedVersion: z.number().int().positive().optional(),
  reason: optionalText(500),
});

export const InspectionSchema = InspectionFields.extend({ ticketId });
export const EstimateSchema = estimateShape.extend({ ticketId }).refine(amountFits, amountIssue);
export const ApprovalSchema = ApprovalFields.extend({
  ticketId,
  estimateId: z.uuid(),
  then: Then.optional(),
});
export const RepairSchema = RepairFields.extend({ ticketId });
export const TestSchema = TestFields.extend({ ticketId, then: Then.optional() });
export const HandoverSchema = HandoverFields.extend({ ticketId });
