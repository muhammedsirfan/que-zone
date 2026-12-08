import { and, asc, eq, isNull, lt, notInArray, sql } from 'drizzle-orm';
import { events } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { logger } from '@/server/lib/logger';
import { redact } from '@/server/lib/redact';

export type DomainEvent = typeof events.$inferSelect;
export type EventHandler = (event: DomainEvent) => Promise<void>;

const handlers = new Map<string, EventHandler[]>();
const MAX_ATTEMPTS = 10;
const BATCH = 100;

export function subscribe(type: string, handler: EventHandler): () => void {
  handlers.set(type, [...(handlers.get(type) ?? []), handler]);
  return () => {
    handlers.set(
      type,
      (handlers.get(type) ?? []).filter((h) => h !== handler),
    );
  };
}

/** One batch in its own transaction. SKIP LOCKED lets several server instances dispatch safely. */
async function dispatchBatch(failed: string[]): Promise<number> {
  return withSystem(async (tx) => {
    const pending = await tx
      .select()
      .from(events)
      .where(
        and(
          isNull(events.dispatchedAt),
          lt(events.attempts, MAX_ATTEMPTS),
          failed.length ? notInArray(events.id, failed) : undefined,
        ),
      )
      .orderBy(asc(events.occurredAt))
      .limit(BATCH)
      .for('update', { skipLocked: true });

    for (const event of pending) {
      try {
        for (const handler of handlers.get(event.type) ?? []) await handler(event);
        await tx
          .update(events)
          .set({ dispatchedAt: sql`now()` })
          .where(eq(events.id, event.id));
      } catch (error) {
        failed.push(event.id);
        const message = String(redact(error instanceof Error ? error.message : String(error)));
        logger.warn('event handler failed', { eventId: event.id, type: event.type, error: message });
        await tx
          .update(events)
          .set({ attempts: event.attempts + 1, lastError: message.slice(0, 500) })
          .where(eq(events.id, event.id));
      }
    }
    return pending.length;
  });
}

/** Delivers waiting events. Never throws: the change that caused them is already saved. */
export async function dispatchPending(): Promise<void> {
  const failed: string[] = [];
  try {
    for (let round = 0; round < 20; round += 1) {
      if ((await dispatchBatch(failed)) < BATCH) return;
    }
  } catch (error) {
    logger.error('event dispatch failed', { error });
  }
}
