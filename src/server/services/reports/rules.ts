/** Report maths with no database (Q119, Q120). Dates are YYYY-MM-DD in the business time zone. */

export const DEFAULT_DAYS = 30;
export const MAX_DAYS = 366;

const DAY = 86_400_000;
const toDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);

export interface DayRange {
  from: string;
  to: string;
  /** Both ends included. */
  days: number;
}

/**
 * The range asked for, made safe: missing ends default to the last 30 days up to today, the ends are put in
 * order, and a range longer than a year keeps its end and starts a year before it.
 */
export function resolveRange(input: { from?: string; to?: string }, today: string): DayRange {
  let to = input.to && !Number.isNaN(ms(input.to)) ? input.to : today;
  let from =
    input.from && !Number.isNaN(ms(input.from)) ? input.from : toDay(ms(to) - (DEFAULT_DAYS - 1) * DAY);
  if (ms(from) > ms(to)) [from, to] = [to, from];
  if ((ms(to) - ms(from)) / DAY + 1 > MAX_DAYS) from = toDay(ms(to) - (MAX_DAYS - 1) * DAY);
  return { from, to, days: (ms(to) - ms(from)) / DAY + 1 };
}

export type BucketUnit = 'day' | 'week' | 'month';

/** By day up to 31 days, by week up to 120, else by month (Q119). */
export function bucketUnit(days: number): BucketUnit {
  if (days <= 31) return 'day';
  if (days <= 120) return 'week';
  return 'month';
}

/** The first day of the bucket a day falls in: itself, its Monday, or the 1st of its month. */
export function bucketStart(day: string, unit: BucketUnit): string {
  if (unit === 'day') return day;
  if (unit === 'month') return `${day.slice(0, 7)}-01`;
  const weekday = (new Date(ms(day)).getUTCDay() + 6) % 7; // Monday = 0
  return toDay(ms(day) - weekday * DAY);
}

/** Every bucket of the range, oldest first, so empty periods show as zero. */
export function bucketsOf(range: DayRange, unit: BucketUnit): string[] {
  const keys: string[] = [];
  let key = bucketStart(range.from, unit);
  while (ms(key) <= ms(range.to)) {
    keys.push(key);
    if (unit === 'day') key = toDay(ms(key) + DAY);
    else if (unit === 'week') key = toDay(ms(key) + 7 * DAY);
    else {
      const d = new Date(ms(key));
      key = toDay(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
    }
  }
  return keys;
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

export function average(values: number[]): number | null {
  return values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
}

/** A share as a whole percent, or null when there is nothing to divide. */
export function percent(part: number, whole: number): number | null {
  return whole === 0 ? null : Math.round((part / whole) * 100);
}

/** One CSV field: quoted when it holds a comma, quote or line break; formulas are defused for spreadsheets. */
export function csvField(value: string | number | null): string {
  if (value === null) return '';
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text) && typeof value === 'string') text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
