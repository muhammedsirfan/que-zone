/** Instants are stored in UTC and shown in the business time zone. */
export function formatDateTime(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone }).format(
    instant,
  );
}

/** Overdue (PLAN Q17): the expected day is before today in the business time zone, and still open. */
export function isOverdue(expectedDate: string | null, closed: boolean, today: string): boolean {
  return !!expectedDate && !closed && expectedDate < today;
}

/** A calendar date ("2026-03-05") has no time zone; format it without shifting. */
export function formatDate(isoDate: string): string {
  return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'UTC' }).format(
    new Date(`${isoDate}T00:00:00Z`),
  );
}

/** The wall-clock time of an instant in a time zone, as a `datetime-local` value. */
export function toZonedInput(instant: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}

/** Reads a `datetime-local` value ("2026-03-05T10:00") as wall-clock time in a time zone. */
export function fromZonedInput(value: string, timeZone: string): Date {
  const wall = Date.parse(`${value}Z`);
  const offsetAt = (instant: number) => Date.parse(`${toZonedInput(new Date(instant), timeZone)}Z`) - instant;
  // The second pass corrects the offset when the first guess falls across a daylight saving change.
  const guess = wall - offsetAt(wall);
  return new Date(wall - offsetAt(guess));
}
