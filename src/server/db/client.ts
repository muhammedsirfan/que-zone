import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { getEnv } from '@/server/env';
import * as schema from './schema';

/**
 * PRIVILEGED connection: it bypasses RLS. Only with-actor.ts and system.ts may import this file
 * (enforced by tests/architecture).
 */
type Database = PostgresJsDatabase<typeof schema> & { $client: postgres.Sql };

const holder = globalThis as unknown as { qzDb?: Database };

export function getDb(): Database {
  holder.qzDb ??= drizzle(postgres(getEnv().DATABASE_URL, { prepare: false, max: 10 }), { schema });
  return holder.qzDb;
}

export async function closeDb(): Promise<void> {
  await holder.qzDb?.$client.end({ timeout: 5 });
  holder.qzDb = undefined;
}

export type Tx = Parameters<Parameters<Database['transaction']>[0]>[0];
