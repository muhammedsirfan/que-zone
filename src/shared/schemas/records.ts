import { z } from 'zod';
import { APPROVAL_CHANNELS } from '@/shared/domain/enums';
import { parseQuantity } from '@/shared/domain/estimate';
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

export const ESTIMATE_LINE_KINDS = ['part', 'labour', 'other'] as const;

const lineShape = z.object({
  kind: z.enum(ESTIMATE_LINE_KINDS, { error: STRINGS.validation.required }),
  description: requiredText(200),
  /** Up to two decimals, as typed. */
  quantity: requiredText(10),
  /** In major units, as typed. */
  unitPrice: requiredText(20),
});
export type EstimateLineFields = z.output<typeof lineShape>;

/**
 * Lines (M17), or the older single `amount` with no lines and no tax. The server works out line totals,
 * tax and the total; nothing the client adds up is trusted.
 */
const estimateShape = z.object({
  amount: optionalText(20),
  lines: z.array(lineShape).max(50).optional(),
  currency,
  notes: optionalText(2000),
});
type EstimateValue = z.output<typeof estimateShape>;

// Zod runs these even when the currency already failed, and an unknown code would make toMinor throw.
function checkEstimate(value: EstimateValue, ctx: z.RefinementCtx) {
  const known = CURRENCIES.has(value.currency);
  if (value.lines?.length) {
    value.lines.forEach((line, i) => {
      if (parseQuantity(line.quantity) === null)
        ctx.addIssue({
          code: 'custom',
          path: ['lines', i, 'quantity'],
          message: STRINGS.validation.quantity,
        });
      if (known && toMinor(line.unitPrice, value.currency) === null)
        ctx.addIssue({ code: 'custom', path: ['lines', i, 'unitPrice'], message: STRINGS.validation.amount });
    });
  } else if (value.amount === undefined) {
    ctx.addIssue({ code: 'custom', path: ['lines'], message: STRINGS.validation.estimateEmpty });
  } else if (known && toMinor(value.amount, value.currency) === null) {
    ctx.addIssue({ code: 'custom', path: ['amount'], message: STRINGS.validation.amount });
  }
}
export const EstimateFields = estimateShape.superRefine(checkEstimate);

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
export const EstimateSchema = estimateShape.extend({ ticketId }).superRefine(checkEstimate);
export const ApprovalSchema = ApprovalFields.extend({
  ticketId,
  estimateId: z.uuid(),
  /** How the decision reached us. Staff default to `in_person`; the tracking page says `tracking_link`. */
  channel: z.enum(APPROVAL_CHANNELS).default('in_person'),
  then: Then.optional(),
});
export const RepairSchema = RepairFields.extend({ ticketId });
export const TestSchema = TestFields.extend({ ticketId, then: Then.optional() });
export const HandoverSchema = HandoverFields.extend({ ticketId });

export const HandoverCheckSchema = z.object({ ticketId, itemId: z.uuid(), checked: z.boolean() });
/** What a scanner read: the token of a sticker, already taken out of its address. */
export const HandoverScanSchema = z.object({ ticketId, token: z.string().min(1).max(100) });
