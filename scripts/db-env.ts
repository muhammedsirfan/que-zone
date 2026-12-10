/** Writes .env.local for the LOCAL Supabase stack. Existing secrets of our own are kept. */
import { execSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { parse } from 'dotenv';

const status = parse(execSync('pnpm exec supabase status -o env', { encoding: 'utf8' }));
const old = existsSync('.env.local') ? parse(readFileSync('.env.local')) : {};
const need = (...names: string[]) => {
  const value = names.map((n) => status[n]).find(Boolean);
  if (!value) throw new Error(`supabase status did not report ${names.join(' or ')}`);
  return value;
};
const secret = (name: string, make: () => string) => old[name] || make();
const dbUrl = need('DB_URL');

const env = {
  NEXT_PUBLIC_SUPABASE_URL: need('API_URL'),
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: need('PUBLISHABLE_KEY', 'ANON_KEY'),
  SUPABASE_SECRET_KEY: need('SECRET_KEY', 'SERVICE_ROLE_KEY'),
  DATABASE_URL: dbUrl,
  DIRECT_DATABASE_URL: dbUrl,
  APP_BASE_URL: old.APP_BASE_URL || 'http://localhost:3000',
  SEED_DEFAULT_PASSWORD: secret('SEED_DEFAULT_PASSWORD', () => `Dev-${randomBytes(9).toString('base64url')}`),
  QR_SECRETS: secret('QR_SECRETS', () => `a:${randomBytes(32).toString('base64')}`),
  QR_ACTIVE_KID: old.QR_ACTIVE_KID || 'a',
  IP_HASH_SECRET: secret('IP_HASH_SECRET', () => randomBytes(32).toString('base64')),
  // Local mail catcher (Mailpit, from the Supabase stack). Your own values win.
  SMTP_HOST: old.SMTP_HOST ?? '127.0.0.1',
  SMTP_PORT: old.SMTP_PORT || '54325',
  SMTP_USER: old.SMTP_USER ?? '',
  SMTP_PASSWORD: old.SMTP_PASSWORD ?? '',
  SMTP_FROM: old.SMTP_FROM || 'noreply@que-zone.local',
};

// Keep every other variable of your own (GEMINI_API_KEY and the like).
const kept = Object.fromEntries(Object.entries(old).filter(([key]) => !(key in env)));

writeFileSync(
  '.env.local',
  Object.entries({ ...env, ...kept })
    .map(([key, value]) => `${key}=${value}`)
    .join('\n') + '\n',
);
process.stdout.write('.env.local written.\n');
