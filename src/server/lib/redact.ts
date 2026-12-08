/** Removes personal data and secrets before anything is logged or audited (PLAN §8.4). */
const REDACTED = '[redacted]';
const SENSITIVE_KEY = /^(phone|phone_?e164|email|password|token|authorization|cookie|secret)$/i;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// 8+ digits, optionally split by spaces, brackets or dashes, not glued to letters or UUID segments.
const PHONE = /(?<![A-Za-z0-9-])\+?\d(?:[\s()-]{0,2}\d){7,}(?![A-Za-z0-9-])/g;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
// Captured so that split() keeps UUIDs as separate, untouched parts (an all-digit UUID looks like a phone).
const UUID = /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/gi;

function redactString(value: string): string {
  return value
    .split(UUID)
    .map((part, index) =>
      index % 2 === 1
        ? part
        : part.replace(EMAIL, REDACTED).replace(PHONE, (m) => (ISO_DATE.test(m) ? m : REDACTED)),
    )
    .join('');
}

export function redact(value: unknown, seen: WeakSet<object> = new WeakSet()): unknown {
  if (typeof value === 'string') return redactString(value);
  if (typeof value !== 'object' || value === null) return value;
  if (value instanceof Date) return value;
  if (seen.has(value)) return '[circular]';
  seen.add(value);
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactString(value.message),
      stack: value.stack ? redactString(value.stack) : undefined,
      cause: value.cause === undefined ? undefined : redact(value.cause, seen),
    };
  }
  if (Array.isArray(value)) return value.map((item) => redact(item, seen));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SENSITIVE_KEY.test(key) && item != null ? REDACTED : redact(item, seen),
    ]),
  );
}

/** For places that need a recognisable but safe number, e.g. audit diffs. */
export function maskPhone(e164: string): string {
  if (e164.length < 8) return REDACTED;
  return `${e164.slice(0, 4)}${'*'.repeat(e164.length - 6)}${e164.slice(-2)}`;
}
