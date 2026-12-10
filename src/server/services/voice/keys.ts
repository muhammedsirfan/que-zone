import { createHash, randomBytes } from 'node:crypto';

/** Agent API keys look like `qz_` + 32 url-safe characters (spec §5.2). */
export const KEY_PATTERN = /^qz_[A-Za-z0-9_-]{32}$/;

export function newApiKey(): { key: string; prefix: string; hash: string } {
  const key = `qz_${randomBytes(24).toString('base64url')}`;
  return { key, prefix: key.slice(0, 10), hash: hashApiKey(key) };
}

/** Only the hash is stored; a key is found by its hash. */
export function hashApiKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

/** The last four digits of a phone number, the only part of it a call keeps (Q114). */
export function last4(phone: string | undefined | null): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  return digits.length >= 4 ? digits.slice(-4) : null;
}
