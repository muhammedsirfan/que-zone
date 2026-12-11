import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { agentApiKeys, businesses, callSessions, tickets, walletLedger } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import {
  changePlan,
  getBillingState,
  callCharge,
  listPlans,
  topUpByPlatform,
} from '@/server/services/billing';
import { makePlatformContext } from '@/server/services/tenancy';
import { recordProviderCall } from '@/server/services/voice';
import type { CallOutcome } from '@/shared/domain/enums';

/**
 * DEVELOPMENT seed only (M21): switches the voice agent on for the voice companies and gives them a call
 * history over six months in all three languages. Calls go through the real metering path, then only their
 * times (and their ledger rows) are moved back.
 */
/** `finalBalanceMinor`: top up after the calls so the wallet ends here (PhoneDoc: low, one call from blocked). */
export type VoiceCompany = { slug: string; calls: number; finalBalanceMinor?: number };
const VOICE_COMPANIES: VoiceCompany[] = [
  { slug: 'laptops', calls: 48 },
  { slug: 'mobile', calls: 40, finalBalanceMinor: 200 },
];
const LANGUAGES = ['en', 'en', 'ar', 'ar', 'hi'] as const;
const OUTCOMES: CallOutcome[] = [
  'status_given',
  'status_given',
  'status_given',
  'status_given',
  'note_added',
  'not_verified',
  'handed_to_staff',
  'failed',
];

/** A small repeatable random sequence, so every seed run looks the same. */
function sequence(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2 ** 31;
    return state / 2 ** 31;
  };
}

export async function seedVoice(platformUserId: string, companies = VOICE_COMPANIES): Promise<void> {
  const platform = makePlatformContext(platformUserId);
  const voicePlan = (await listPlans()).find((p) => p.key === 'premium');
  if (!voicePlan) throw new Error('plan voice missing (run db:migrate)');
  for (const spec of companies) {
    const [business] = await withSystem((tx) =>
      tx
        .select({ id: businesses.id, settings: businesses.settings })
        .from(businesses)
        .where(eq(businesses.slug, spec.slug)),
    );
    if (!business) continue;
    const existing = await withSystem((tx) =>
      tx
        .select({ id: callSessions.id })
        .from(callSessions)
        .where(eq(callSessions.businessId, business.id))
        .limit(1),
    );
    if (existing.length > 0) continue;
    // A database seeded before M21 has this company on Starter: move it, before any call is charged.
    const state = await getBillingState(business.id);
    if (state.subscription && !state.entitlements.features.voice) {
      await changePlan(platform, business.id, { planId: voicePlan.id, bandId: voicePlan.bands[1]!.id });
    }

    await withSystem(async (tx) => {
      const voice = {
        enabled: true,
        languages: ['en', 'ar', 'hi'],
        greeting: { en: '', ar: '', hi: '' },
        hours: [0, 1, 2, 3, 4, 5].map((day) => ({ day, open: '09:00', close: '20:00' })),
      };
      await tx
        .update(businesses)
        .set({ settings: { ...(business.settings as object), voice } })
        .where(eq(businesses.id, business.id));
      // A key nobody knows: it only shows on the screen. Make a real one there.
      const key = `qz_${randomBytes(24).toString('base64url')}`;
      await tx.insert(agentApiKeys).values({
        businessId: business.id,
        name: 'Voice provider (demo)',
        keyPrefix: key.slice(0, 10),
        keyHash: createHash('sha256').update(key).digest('hex'),
      });
    });

    const numbers = await withSystem((tx) =>
      tx.select({ number: tickets.ticketNumber }).from(tickets).where(eq(tickets.businessId, business.id)),
    );
    const random = sequence(spec.calls);
    const calls = Array.from({ length: spec.calls }, () => {
      const outcome = OUTCOMES[Math.floor(random() * OUTCOMES.length)]!;
      const ticket = numbers[Math.floor(random() * numbers.length)]?.number;
      return {
        type: 'call.ended' as const,
        externalId: `seed-${randomUUID()}`,
        channel: random() < 0.85 ? ('phone' as const) : ('web' as const),
        language: LANGUAGES[Math.floor(random() * LANGUAGES.length)]!,
        durationSeconds: 40 + Math.floor(random() * 360),
        outcome,
        summary: outcome === 'note_added' ? 'Customer asked when it will be ready.' : undefined,
        ticketNumber: outcome === 'failed' ? undefined : ticket,
        verified: outcome !== 'not_verified' && outcome !== 'failed',
      };
    });

    // The opening top-up comes first, so the balance history never runs below zero; when the company
    // should end on a set balance, the top-up is sized for it.
    const after = await getBillingState(business.id);
    const rate = after.subscription?.voiceRateMinorPerMin ?? 0;
    const cost = calls.reduce((sum, c) => sum + callCharge(c.durationSeconds, rate), 0);
    const opening =
      spec.finalBalanceMinor !== undefined
        ? spec.finalBalanceMinor + cost - after.entitlements.balanceMinor
        : Math.max(0, cost - after.entitlements.balanceMinor);
    if (opening > 0) {
      await topUpByPlatform(platform, business.id, {
        amount: (opening / 100).toFixed(2),
        note: 'Opening balance',
      });
      await withSystem((tx) =>
        tx
          .update(walletLedger)
          .set({ createdAt: sql`${walletLedger.createdAt} - interval '181 days'` })
          .where(and(eq(walletLedger.businessId, business.id), eq(walletLedger.kind, 'topup'))),
      );
    }

    const made: { id: string; ageDays: number }[] = [];
    for (const [i, call] of calls.entries()) {
      const { id } = await recordProviderCall(business.id, 'simulator', call);
      made.push({ id, ageDays: Math.floor(((spec.calls - i) / spec.calls) * 180) });
    }
    await withSystem(async (tx) => {
      for (const call of made) {
        const shift = sql`make_interval(days => ${call.ageDays})`;
        await tx
          .update(callSessions)
          .set({
            startedAt: sql`${callSessions.startedAt} - ${shift}`,
            endedAt: sql`${callSessions.endedAt} - ${shift}`,
            createdAt: sql`${callSessions.createdAt} - ${shift}`,
          })
          .where(eq(callSessions.id, call.id));
        await tx
          .update(walletLedger)
          .set({ createdAt: sql`${walletLedger.createdAt} - ${shift}` })
          .where(and(eq(walletLedger.businessId, business.id), eq(walletLedger.callSessionId, call.id)));
      }
    });
    process.stdout.write(`${spec.slug}: voice on, ${spec.calls} calls\n`);
  }
}
