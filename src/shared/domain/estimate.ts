import { toMinor } from './money';

export interface EstimateLineInput {
  /** A decimal with at most two places, as typed. */
  quantity: string;
  /** In major units, as typed ("12.50"). */
  unitPrice: string;
}

export interface EstimateTotals {
  /** One entry per input line, in minor units. */
  lineTotals: number[];
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
}

/** Quantity in hundredths ("1.5" is 150), or null when it is not a positive number with at most two places. */
export function parseQuantity(text: string): number | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(text.trim());
  if (!match) return null;
  const hundredths = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return Number.isSafeInteger(hundredths) && hundredths > 0 ? hundredths : null;
}

/** Whole minor units, rounding half up. Integer maths only, so 0.1 + 0.2 style drift cannot happen. */
const roundDiv = (numerator: number, denominator: number) =>
  Math.floor((numerator * 2 + denominator) / (denominator * 2));

/** One stored line: quantity ("1.5") times the unit price in minor units, rounded to a minor unit. */
export function lineTotalMinor(quantity: string, unitPriceMinor: number): number {
  const hundredths = parseQuantity(quantity);
  return hundredths === null ? 0 : roundDiv(hundredths * unitPriceMinor, 100);
}

/**
 * Line totals, subtotal, tax and total. A line is quantity times unit price, rounded to a minor unit; tax is
 * on the subtotal. Inputs must already be valid (the schema checks them); an invalid line counts as zero.
 */
export function computeEstimate(
  lines: EstimateLineInput[],
  taxRateBp: number,
  currency: string,
): EstimateTotals {
  const lineTotals = lines.map((line) => {
    const unit = toMinor(line.unitPrice, currency);
    return unit === null ? 0 : lineTotalMinor(line.quantity, unit);
  });
  const subtotalMinor = lineTotals.reduce((sum, n) => sum + n, 0);
  const taxMinor = roundDiv(subtotalMinor * taxRateBp, 10_000);
  return { lineTotals, subtotalMinor, taxMinor, totalMinor: subtotalMinor + taxMinor };
}
