import { getDb, type Tx } from './client';

export { closeDb } from './client';

/**
 * Privileged transaction that BYPASSES RLS. Import is restricted to the places listed in PLAN D4
 * (enforced by tests/architecture).
 */
export function withSystem<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  return getDb().transaction(fn);
}
