import { AsyncLocalStorage } from 'node:async_hooks';
import { sql } from 'drizzle-orm';
import { getDb, type Tx } from './client';

export type { Tx } from './client';

type Scope = { tx: Tx; key: string };
const store = new AsyncLocalStorage<Scope>();

export function currentTx(): Tx | undefined {
  return store.getStore()?.tx;
}

/**
 * Runs fn in a transaction as the `authenticated` database role with the user's identity, so RLS applies
 * (PLAN D4). Nested calls for the same user and business join the open transaction.
 */
export async function withActor<T>(
  actor: { userId: string | null; businessId: string },
  fn: (tx: Tx) => Promise<T>,
): Promise<T> {
  return run(actor.userId, actor.businessId, fn);
}

/** Like withActor, before the business is known (login). RLS still applies. */
export async function withUser<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return run(userId, '', fn);
}

async function run<T>(userId: string | null, businessId: string, fn: (tx: Tx) => Promise<T>): Promise<T> {
  if (!userId) throw new Error('A database scope needs a user id');
  const key = `${userId}:${businessId}`;
  const active = store.getStore();
  if (active) {
    if (active.key !== key) throw new Error('Cannot switch user inside an open transaction');
    return fn(active.tx);
  }
  return getDb().transaction(async (tx) => {
    const claims = JSON.stringify({ sub: userId, role: 'authenticated' });
    await tx.execute(
      sql`select set_config('request.jwt.claims', ${claims}, true), set_config('app.business_id', ${businessId}, true)`,
    );
    await tx.execute(sql`set local role authenticated`);
    return store.run({ tx, key }, () => fn(tx));
  });
}
