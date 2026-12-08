import { config } from 'dotenv';
import { afterAll } from 'vitest';
import { closeDb } from '@/server/db/system';

config({ path: '.env.local', quiet: true });

afterAll(async () => {
  await closeDb();
});
