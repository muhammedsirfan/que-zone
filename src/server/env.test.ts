import { describe, expect, it } from 'vitest';
import { parseEnv } from './env';

const valid = {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'pk',
  SUPABASE_SECRET_KEY: 'sk',
  DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:54322/postgres',
  APP_BASE_URL: 'http://localhost:3000',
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
});
