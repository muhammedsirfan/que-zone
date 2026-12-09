import { maskPhone, redact } from '@/server/lib/redact';

const FREE_TEXT = new Set([
  'problemDescription',
  'itemConditionNotes',
  'body',
  'notes',
  'findings',
  'reason',
]);

/** Audit rows keep what changed, but never a full phone number or email address (PLAN §8.4). */
export function redactForAudit(value: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      // Custom field values may be personal (a plate, a date of purchase): keep only which fields were set.
      if (key === 'customFields' && item && typeof item === 'object') return [key, Object.keys(item)];
      if (typeof item !== 'string') return [key, item];
      if (/phone/i.test(key)) return [key, maskPhone(item)];
      if (/email/i.test(key)) return [key, '[redacted]'];
      return [key, FREE_TEXT.has(key) ? redact(item) : item];
    }),
  );
}
