import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

const valid = {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'pk',
  SUPABASE_SECRET_KEY: 'sk',
  DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  APP_BASE_URL: 'http://localhost:3000',
  QR_SECRETS: `a:${Buffer.alloc(32, 1).toString('base64')}`,
  QR_ACTIVE_KID: 'a',
  IP_HASH_SECRET: 'ip-secret-of-enough-length',
};

describe('parseEnv', () => {
  it('accepts a complete environment', () => {
    expect(parseEnv(valid).APP_BASE_URL).toBe('http://localhost:3000');
  });

  it('names the missing variables without printing values', () => {
    expect(() => parseEnv({ ...valid, SUPABASE_SECRET_KEY: undefined, DATABASE_URL: '' })).toThrow(
      /SUPABASE_SECRET_KEY.*DATABASE_URL|DATABASE_URL.*SUPABASE_SECRET_KEY/s,
    );
  });

  it('reads the QR signing keys and the status page limit', () => {
    const env = parseEnv({ ...valid, APP_BASE_URL: 'http://localhost:3000/' });
    expect(env.QR_SECRETS.get('a')).toHaveLength(32);
    expect(env.APP_BASE_URL).toBe('http://localhost:3000');
    expect(env.STATUS_PAGE_LIMIT).toBe(30);
    expect(parseEnv({ ...valid, STATUS_PAGE_LIMIT: '5' }).STATUS_PAGE_LIMIT).toBe(5);
  });

  it('refuses a short or unlisted QR key', () => {
    expect(() => parseEnv({ ...valid, QR_SECRETS: 'a:c2hvcnQ=' })).toThrow(/QR_SECRETS/);
    expect(() => parseEnv({ ...valid, QR_ACTIVE_KID: 'b' })).toThrow(/QR_ACTIVE_KID/);
  });
});
