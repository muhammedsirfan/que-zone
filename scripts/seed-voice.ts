import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { and, eq, sql } from 'drizzle-orm';
import { agentApiKeys, businesses, callSessions, tickets, walletLedger } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { recordProviderCall } from '@/server/services/voice';
import type { CallOutcome } from '@/shared/domain/enums';

/**
 * DEVELOPMENT seed only (M21): switches the voice agent on for the voice companies and gives them a call
 * history over six months in all three languages. Calls go through the real metering path, then only their
 * times (and their ledger rows) are moved back.
 */
const VOICE_COMPANIES = [{ slug: 'laptops', calls: 48 }];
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

export async function seedVoice(): Promise<void> {
  for (const spec of VOICE_COMPANIES) {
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
    const made: { id: string; ageDays: number }[] = [];
    for (let i = 0; i < spec.calls; i++) {
      const outcome = OUTCOMES[Math.floor(random() * OUTCOMES.length)]!;
      const ticket = numbers[Math.floor(random() * numbers.length)]?.number;
      const { id } = await recordProviderCall(business.id, 'simulator', {
        type: 'call.ended',
        externalId: `seed-${randomUUID()}`,
        channel: random() < 0.85 ? 'phone' : 'web',
        language: LANGUAGES[Math.floor(random() * LANGUAGES.length)]!,
        durationSeconds: 40 + Math.floor(random() * 360),
        outcome,
        summary: outcome === 'note_added' ? 'Customer asked when it will be ready.' : undefined,
        ticketNumber: outcome === 'failed' ? undefined : ticket,
        verified: outcome !== 'not_verified' && outcome !== 'failed',
      });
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
