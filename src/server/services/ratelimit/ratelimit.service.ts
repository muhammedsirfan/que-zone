import { sql } from 'drizzle-orm';
import { withSystem } from '@/server/db/system';
import { RateLimitError } from '@/server/lib/errors';

/**
 * Counts one call against a fixed window kept in Postgres, so it also works across server instances
 * (PLAN D18). Privileged: the table is not reachable by users.
 */
export async function hit(key: string, limit: { max: number; windowSec: number }): Promise<void> {
  const rows = await withSystem((tx) =>
    tx.execute(sql`select app.rate_limit_hit(${key}, ${limit.max}, ${limit.windowSec}) as allowed`),
  );
  if (!rows[0]?.allowed) throw new RateLimitError();
}
