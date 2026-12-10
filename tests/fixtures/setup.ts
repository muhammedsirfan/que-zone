import { config } from 'dotenv';
import { afterAll } from 'vitest';
import { closeDb } from '@/server/db/system';

config({ path: '.env.local', quiet: true });
// Tests never send email; the log channel records what would have gone out.
process.env.SMTP_HOST = '';
// Tests never call Google: assistant tests replace `fetch` for its address.
process.env.GEMINI_API_KEY = 'test-key';

afterAll(async () => {
  await closeDb();
});
