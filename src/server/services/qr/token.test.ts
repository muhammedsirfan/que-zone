import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { decodeToken, encodeToken, type QrKeys } from './token';

const keys: QrKeys = new Map([['a', randomBytes(32)]]);
const ticketId = '3f2b8c1e-9a4d-4e7b-8c21-5d6f0a9b1c2e';
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** What the ticket row says: the token is valid only for its current version. */
function valid(token: string, version = 1, use: QrKeys = keys): boolean {
  return decodeToken(token, use)?.verify(version) ?? false;
}

describe('QR token', () => {
  const token = encodeToken(ticketId, 1, keys, 'a');

  it('is 39 URL-safe characters that carry the ticket id', () => {
    expect(token).toMatch(/^a[A-Za-z0-9_-]{38}$/);
    expect(decodeToken(token, keys)?.ticketId).toBe(ticketId);
    expect(valid(token)).toBe(true);
  });

  it('is refused for any other version of the ticket', () => {
    expect(valid(token, 2)).toBe(false);
  });

  it('is refused when any one character is changed', () => {
    for (let at = 0; at < token.length; at++) {
      for (const other of alphabet) {
        if (other === token[at]) continue;
        const tampered = token.slice(0, at) + other + token.slice(at + 1);
        expect(valid(tampered), `position ${at} as ${other}`).toBe(false);
      }
    }
  });

  it('is refused with another length or other characters', () => {
    for (const bad of ['', token.slice(1), `${token}A`, `${token.slice(0, 38)}=`, `${token.slice(0, 38)}.`]) {
      expect(decodeToken(bad, keys), bad).toBeNull();
    }
  });

  it('is refused under an unknown key id', () => {
    expect(decodeToken(`b${token.slice(1)}`, keys)).toBeNull();
  });

  it('stays valid after the key is rotated, while the old key is still listed', () => {
    const rotated: QrKeys = new Map([...keys, ['b', randomBytes(32)]]);
    const fresh = encodeToken(ticketId, 1, rotated, 'b');
    expect(fresh[0]).toBe('b');
    expect(valid(token, 1, rotated)).toBe(true);
    expect(valid(fresh, 1, rotated)).toBe(true);
    expect(valid(token, 1, new Map([['b', rotated.get('b')!]]))).toBe(false);
  });

  it('a staff sticker cannot open the customer link, and the customer link cannot scan (spec §6.3)', () => {
    const track = encodeToken(ticketId, 1, keys, 'a', 'track');
    expect(track).not.toBe(token);
    expect(decodeToken(track, keys, 'track')?.verify(1)).toBe(true);
    expect(decodeToken(track, keys)?.verify(1)).toBe(false);
    expect(decodeToken(token, keys, 'track')?.verify(1)).toBe(false);
  });
});
