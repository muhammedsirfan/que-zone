import { and, eq, gte, isNotNull, ne, sql } from 'drizzle-orm';
import { callSessions, chatSessions, planBands, plans, subscriptions } from '@/server/db/schema';
import type { Tx } from '@/server/db/with-actor';
import type { Usage } from './rules';

/**
 * AI use in the subscription's current period (M34): chats started and started minutes of ended calls.
 * `exceptCallId` leaves out a call being charged in the same transaction.
 */
export async function periodUsage(
  tx: Tx,
  businessId: string,
  periodStart: string,
  options: { exceptCallId?: string } = {},
): Promise<Usage> {
  const since = new Date(`${periodStart}T00:00:00Z`);
  const [chats] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(chatSessions)
    .where(and(eq(chatSessions.businessId, businessId), gte(chatSessions.createdAt, since)));
  const [calls] = await tx
    .select({ minutes: sql<number>`coalesce(sum(ceil(${callSessions.durationSeconds} / 60.0)), 0)::int` })
    .from(callSessions)
    .where(
      and(
        eq(callSessions.businessId, businessId),
        isNotNull(callSessions.endedAt),
        gte(callSessions.startedAt, since),
        options.exceptCallId ? ne(callSessions.id, options.exceptCallId) : undefined,
      ),
    );
  return { chats: chats?.n ?? 0, voiceMinutes: calls?.minutes ?? 0 };
}

export interface PlanTerms {
  periodStart: string;
  mode: string;
  voiceRateMinorPerMin: number;
  chatPriceMinor: number;
  included: Usage;
}

/** What a business's plan includes and charges, for metering. Null with no subscription. */
export async function planTerms(tx: Tx, businessId: string): Promise<PlanTerms | null> {
  const [row] = await tx
    .select({
      periodStart: subscriptions.currentPeriodStart,
      mode: subscriptions.voiceBillingMode,
      voiceRateMinorPerMin: subscriptions.voiceRateMinorPerMin,
      chatPriceMinor: plans.chatPriceMinor,
      chats: plans.includedChats,
      voiceMinutes: plans.includedVoiceMinutes,
    })
    .from(subscriptions)
    .innerJoin(plans, eq(plans.id, subscriptions.planId))
    .innerJoin(planBands, eq(planBands.id, subscriptions.bandId))
    .where(eq(subscriptions.businessId, businessId));
  if (!row) return null;
  const { chats, voiceMinutes, ...rest } = row;
  return { ...rest, included: { chats, voiceMinutes } };
}
