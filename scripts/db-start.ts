/**
 * Starts the local Supabase stack. When .env.local names a real SMTP server (not the local mail catcher),
 * Supabase Auth sends its emails (password reset) through it too; otherwise they go to Mailpit
 * (http://127.0.0.1:54324). The CLI reads SUPABASE_AUTH_EMAIL_SMTP_* as overrides of supabase/config.jsonc.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { parse } from 'dotenv';

const local = existsSync('.env.local') ? parse(readFileSync('.env.local')) : {};
const host = local.SMTP_HOST?.trim() ?? '';
const isRealServer = host !== '' && !['127.0.0.1', 'localhost', '::1'].includes(host);
const ready = isRealServer && local.SMTP_USER && local.SMTP_PASSWORD && local.SMTP_FROM;

const env: NodeJS.ProcessEnv = { ...process.env };
if (ready) {
  Object.assign(env, {
    SUPABASE_AUTH_EMAIL_SMTP_ENABLED: 'true',
    SUPABASE_AUTH_EMAIL_SMTP_HOST: host,
    SUPABASE_AUTH_EMAIL_SMTP_PORT: local.SMTP_PORT || '587',
    SUPABASE_AUTH_EMAIL_SMTP_USER: local.SMTP_USER,
    SUPABASE_AUTH_EMAIL_SMTP_PASS: local.SMTP_PASSWORD,
    SUPABASE_AUTH_EMAIL_SMTP_ADMIN_EMAIL: local.SMTP_FROM,
    SUPABASE_AUTH_EMAIL_SMTP_SENDER_NAME: 'Cue Zone',
  });
  process.stdout.write(`Auth emails go through ${host}.\n`);
} else {
  env.SUPABASE_AUTH_EMAIL_SMTP_ENABLED = 'false';
  process.stdout.write('Auth emails go to the local mail catcher (http://127.0.0.1:54324).\n');
}

// One command string: pnpm is a .cmd file on Windows, so it runs through the shell.
const extra = process.argv.slice(2).filter((a) => /^--?[\w-]+(=[\w.-]+)?$/.test(a));
const result = spawnSync(['pnpm exec supabase start', ...extra].join(' '), {
  stdio: 'inherit',
  env,
  shell: true,
});
process.exitCode = result.status ?? 1;
