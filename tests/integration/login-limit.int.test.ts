import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { hitLogin } from '@/server/services/ratelimit';
import { rawSql, sql } from '../fixtures';

const from = (ip: string) => new Headers({ 'x-forwarded-for': ip });
const address = () => `198.51.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
const email = () => `${randomUUID()}@example.test`;

/** PLAN §12: 10 sign-ins a minute from one address, 5 a minute for one email. */
describe('sign-in limit', () => {
  it('stops the sixth try for one email, from anywhere, in any letter case', async () => {
    const target = email();
    for (let i = 0; i < 5; i++) await hitLogin(from(address()), target);
    await expect(hitLogin(from(address()), target.toUpperCase())).rejects.toMatchObject({
      code: 'QZ_RATE_LIMIT',
    });
  });

  it('stops the eleventh try from one address, whatever the email', async () => {
    const ip = address();
    for (let i = 0; i < 10; i++) await hitLogin(from(ip), email());
    await expect(hitLogin(from(ip), email())).rejects.toMatchObject({ code: 'QZ_RATE_LIMIT' });
  });

  it('keeps neither the email nor the address', async () => {
    const target = email();
    const ip = address();
    await hitLogin(from(ip), target);
    const keys = await rawSql<{ key: string }>(
      sql`select key from rate_limit_buckets where key like 'login%'`,
    );
    expect(keys.length).toBeGreaterThan(0);
    const all = keys.map((k) => k.key).join(' ');
    expect(all).not.toContain(target);
    expect(all).not.toContain(ip);
  });
});
