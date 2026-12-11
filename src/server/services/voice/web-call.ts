import { randomUUID } from 'node:crypto';
import { and, eq, gte, isNull, lt, sql } from 'drizzle-orm';
import { callbackRequests, callSessions, tickets } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import type { Tx } from '@/server/db/with-actor';
import { ConflictError, NotFoundError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import { chargeVoiceInTx } from '@/server/services/billing';
import { customerActor } from '@/server/services/permissions';
import type { PreferredLanguage } from '@/shared/domain/enums';
import { STRINGS } from '@/shared/strings/en';

/**
 * Live calls from the customer's browser (M32). The customer holds the tracking link, so the call belongs to
 * that ticket and counts as verified. The length is the server's own clock, capped: the browser only says
 * when the call ended, never how long it was.
 */
export const WEB_CALL_MAX_SECONDS = 10 * 60;
/** The browser's token lives a minute longer than the cap; a call left open past this was abandoned. */
const ABANDONED_AFTER_SECONDS = WEB_CALL_MAX_SECONDS + 60;

export interface WebCallTarget {
  businessId: string;
  ticketId: string;
}

export const webCallSeconds = (startedAt: Date, now: Date) =>
  Math.max(0, Math.min(WEB_CALL_MAX_SECONDS, Math.round((now.getTime() - startedAt.getTime()) / 1000)));

/** Starts a web call row. Calls of this company left open past the token's life are closed first. */
export async function openWebCall(
  target: WebCallTarget,
  input: { provider: string; language: PreferredLanguage },
): Promise<{ id: string; startedAt: Date }> {
  await closeAbandonedWebCalls(target.businessId);
  return withSystem(async (tx) => {
    const [ticket] = await tx
      .select({ customerId: tickets.customerId })
      .from(tickets)
      .where(and(eq(tickets.id, target.ticketId), eq(tickets.businessId, target.businessId)));
    if (!ticket) throw new NotFoundError();
    const id = randomUUID();
    const startedAt = new Date();
    await tx.insert(callSessions).values({
      id,
      businessId: target.businessId,
      provider: input.provider,
      channel: 'web',
      language: input.language,
      ticketId: target.ticketId,
      customerId: ticket.customerId,
      verified: true,
      startedAt,
    });
    await audit.record(
      tx,
      customerActor(target.businessId, randomUUID()),
      'call.start',
      'call',
      id,
      undefined,
      {
        channel: 'web',
        language: input.language,
      },
    );
    return { id, startedAt };
  });
}

/** The open web call of this ticket with this id, or a not-found error. Tool calls check this first. */
export async function assertOpenWebCall(target: WebCallTarget, callId: string): Promise<void> {
  if (!/^[0-9a-f-]{36}$/i.test(callId)) throw new NotFoundError();
  const [row] = await withSystem((tx) =>
    tx
      .select({ startedAt: callSessions.startedAt })
      .from(callSessions)
      .where(
        and(
          eq(callSessions.id, callId),
          eq(callSessions.businessId, target.businessId),
          eq(callSessions.ticketId, target.ticketId),
          eq(callSessions.channel, 'web'),
          isNull(callSessions.endedAt),
        ),
      ),
  );
  if (!row || webCallSeconds(row.startedAt, new Date()) >= WEB_CALL_MAX_SECONDS) throw new NotFoundError();
}

/** Ends and charges one web call in one transaction. Ending twice is refused, so it is charged once. */
async function finishWebCall(
  tx: Tx,
  businessId: string,
  row: { id: string; ticketId: string | null; startedAt: Date },
  usage: Record<string, number> | null,
): Promise<{ durationSeconds: number; costMinor: number }> {
  const now = new Date();
  const durationSeconds = webCallSeconds(row.startedAt, now);
  // A callback booked during the call is what it achieved; otherwise the customer heard their status.
  const [callback] = row.ticketId
    ? await tx
        .select({ id: callbackRequests.id })
        .from(callbackRequests)
        .where(
          and(
            eq(callbackRequests.ticketId, row.ticketId),
            eq(callbackRequests.kind, 'callback'),
            gte(callbackRequests.createdAt, row.startedAt),
          ),
        )
        .limit(1)
    : [];
  const ended = await tx
    .update(callSessions)
    .set({
      endedAt: now,
      durationSeconds,
      outcome: callback ? 'callback_requested' : 'status_given',
      providerUsage: usage,
    })
    .where(
      and(eq(callSessions.id, row.id), eq(callSessions.businessId, businessId), isNull(callSessions.endedAt)),
    )
    .returning({ id: callSessions.id });
  if (ended.length === 0) throw new ConflictError('QZ_CALL_ENDED', STRINGS.errors.QZ_CALL_ENDED);
  const { costMinor, ledgerId } = await chargeVoiceInTx(tx, businessId, {
    seconds: durationSeconds,
    callSessionId: row.id,
  });
  await tx.update(callSessions).set({ costMinor, ledgerId }).where(eq(callSessions.id, row.id));
  await audit.record(tx, customerActor(businessId, randomUUID()), 'call.end', 'call', row.id, undefined, {
    channel: 'web',
    durationSeconds,
    costMinor,
  });
  return { durationSeconds, costMinor };
}

/** The browser hung up. `usage` is Google's token count as the browser saw it: kept for cost study only. */
export async function closeWebCall(
  target: WebCallTarget,
  callId: string,
  usage: Record<string, number> | null,
): Promise<{ durationSeconds: number; costMinor: number }> {
  if (!/^[0-9a-f-]{36}$/i.test(callId)) throw new NotFoundError();
  return withSystem(async (tx) => {
    const [row] = await tx
      .select({ id: callSessions.id, ticketId: callSessions.ticketId, startedAt: callSessions.startedAt })
      .from(callSessions)
      .where(
        and(
          eq(callSessions.id, callId),
          eq(callSessions.businessId, target.businessId),
          eq(callSessions.ticketId, target.ticketId),
          eq(callSessions.channel, 'web'),
        ),
      );
    if (!row) throw new NotFoundError();
    return finishWebCall(tx, target.businessId, row, usage);
  });
}

/** Web calls nobody ended (the browser closed) are ended at the cap, so the wallet sees every call. */
export async function closeAbandonedWebCalls(businessId: string): Promise<number> {
  return withSystem(async (tx) => {
    const rows = await tx
      .select({ id: callSessions.id, ticketId: callSessions.ticketId, startedAt: callSessions.startedAt })
      .from(callSessions)
      .where(
        and(
          eq(callSessions.businessId, businessId),
          eq(callSessions.channel, 'web'),
          isNull(callSessions.endedAt),
          lt(callSessions.startedAt, sql`now() - make_interval(secs => ${ABANDONED_AFTER_SECONDS})`),
        ),
      );
    for (const row of rows) await finishWebCall(tx, businessId, row, null);
    return rows.length;
  });
}
