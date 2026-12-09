/** A scan token is 39 characters of base64url (PLAN D16). */
const TAG = /\/[st]\/([A-Za-z0-9_-]{39})(?:[?#].*)?$/;
const BARE_TAG = /^[A-Za-z0-9_-]{39}$/;

export type ScanResult = { kind: 'tag'; token: string } | { kind: 'search'; query: string } | null;

/**
 * What a scanned or typed text means. A sticker's address (`/s/…`, or `/t/…` on labels printed before
 * M16) opens the ticket; anything else is searched for, such as a ticket number typed by hand.
 */
export function parseScan(raw: string): ScanResult {
  const text = raw.trim();
  if (!text) return null;
  const tag = TAG.exec(text);
  if (tag) return { kind: 'tag', token: tag[1]! };
  if (BARE_TAG.test(text)) return { kind: 'tag', token: text };
  return { kind: 'search', query: text.slice(0, 100) };
}

/** Where to go for a scan result. */
export function scanTarget(result: Exclude<ScanResult, null>): string {
  return result.kind === 'tag' ? `/s/${result.token}` : `/tickets?q=${encodeURIComponent(result.query)}`;
}
