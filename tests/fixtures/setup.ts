import { config } from 'dotenv';
import { afterAll } from 'vitest';
import { closeDb } from '@/server/db/system';

config({ path: '.env.local', quiet: true });
// Tests never send email; the log channel records what would have gone out.
process.env.SMTP_HOST = '';

afterAll(async () => {
  await closeDb();
});
