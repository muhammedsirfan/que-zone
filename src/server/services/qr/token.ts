import { createHmac, timingSafeEqual } from 'node:crypto';

/** Signing keys by key id. The id is the first character of a token. */
export type QrKeys = ReadonlyMap<string, Buffer>;

/** kid (1) + ticket id as base64url (22) + first 12 bytes of the signature (16), PLAN D16. */
const SHAPE = /^[A-Za-z0-9_-]{39}$/;

/**
 * The staff sticker (`scan`) and the customer's link (`track`) share a shape but not a signature: the track
 * signature covers a `track:` prefix, so neither token can stand in for the other (spec §6.3).
 */
export type TokenPurpose = 'scan' | 'track';

function sign(key: Buffer, ticketId: string, version: number, purpose: TokenPurpose): Buffer {
  const text = purpose === 'track' ? `track:${ticketId}:${version}` : `${ticketId}:${version}`;
  return createHmac('sha256', key).update(text).digest().subarray(0, 12);
}

const toUuid = (bytes: Buffer) =>
  bytes.toString('hex').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');

export function encodeToken(
  ticketId: string,
  version: number,
  keys: QrKeys,
  kid: string,
  purpose: TokenPurpose = 'scan',
): string {
  const key = keys.get(kid);
  if (!key) throw new Error('Unknown QR key id');
  const id = Buffer.from(ticketId.replaceAll('-', ''), 'hex');
  return kid + id.toString('base64url') + sign(key, toUuid(id), version, purpose).toString('base64url');
}

/**
 * Reads a token without touching the database. `verify` needs the ticket's current version, so a
 * regenerated or revoked tag stops working.
 */
export function decodeToken(
  token: string,
  keys: QrKeys,
  purpose: TokenPurpose = 'scan',
): { ticketId: string; verify: (version: number) => boolean } | null {
  if (!SHAPE.test(token)) return null;
  const key = keys.get(token[0]!);
  const encodedId = token.slice(1, 23);
  const id = Buffer.from(encodedId, 'base64url');
  // 22 characters hold 4 bits more than a UUID; accept only the one spelling we produce.
  if (!key || id.length !== 16 || id.toString('base64url') !== encodedId) return null;

  const ticketId = toUuid(id);
  const given = Buffer.from(token.slice(23));
  return {
    ticketId,
    verify: (version) => {
      const expected = Buffer.from(sign(key, ticketId, version, purpose).toString('base64url'));
      return given.length === expected.length && timingSafeEqual(given, expected);
    },
  };
}
