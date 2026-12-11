import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  chargeVoice,
  getEntitlements,
  isChatOpen,
  listPlans,
  recordChat,
  startSubscription,
  topUpByPlatform,
  type Plan,
} from '@/server/services/billing';
import { makePlatformContext } from '@/server/services/tenancy';
import { isWebCallOpen } from '@/server/services/voice';
import { makeBusiness, rawSql, sql } from '../fixtures';
import { makeTicket } from '../fixtures/data';

/** M34: Basic, Standard and Premium; included chats and voice minutes first, then credits. */
const platform = makePlatformContext(randomUUID());
let plans: Record<'basic' | 'standard' | 'premium', Plan>;

beforeAll(async () => {
  const all = await listPlans();
  const find = (key: string) => all.find((p) => p.key === key)!;
  plans = { basic: find('basic'), standard: find('standard'), premium: find('premium') };
});

async function company(plan: keyof typeof plans) {
  const businessId = await makeBusiness();
  await startSubscription(platform, businessId, {
    planId: plans[plan].id,
    bandId: plans[plan].bands[0]!.id,
    trialDays: 0,
  });
  const { id: ticketId } = await makeTicket(businessId);
  return { businessId, ticketId };
}

/** Marks `n` chats as already held this period. */
async function usedChats(businessId: string, ticketId: string, n: number) {
  await rawSql(sql`insert into chat_sessions (business_id, ticket_id, language, included)
    select ${businessId}, ${ticketId}, 'en', true from generate_series(1, ${n})`);
}

describe('the three plans', () => {
  it('are priced by 1-3, 4-7 and 8-10 staff, with the agreed AI allowances', () => {
    const bands = (p: Plan) => p.bands.map((b) => [b.minStaff, b.maxStaff, b.monthlyPriceMinor]);
    expect(bands(plans.basic)).toEqual([
      [1, 3, 14900],
      [4, 7, 24900],
      [8, 10, 34900],
    ]);
    expect(bands(plans.standard)).toEqual([
      [1, 3, 24900],
      [4, 7, 39900],
      [8, 10, 54900],
    ]);
    expect(bands(plans.premium)).toEqual([
      [1, 3, 44900],
      [4, 7, 69900],
      [8, 10, 94900],
    ]);
    expect(plans.basic.features).toEqual({ chat: false, voice: false, phone: false, reportsExport: false });
    // M36 (Q149): Standard has the chat and the web call; Premium adds real phone calls.
    expect(plans.standard).toMatchObject({
      features: { chat: true, voice: true, phone: false, reportsExport: true },
      includedChats: 300,
      includedVoiceMinutes: 100,
      chatPriceMinor: 25,
    });
    expect(plans.premium).toMatchObject({
      features: { chat: true, voice: true, phone: true, reportsExport: true },
      includedChats: 300,
      includedVoiceMinutes: 100,
    });
  });

  it('Basic offers no AI chat', async () => {
    const { businessId } = await company('basic');
    expect(await isChatOpen(businessId)).toBe(false);
  });

  it('Standard offers the chat and the web call but not phone calls (M36)', async () => {
    const { businessId } = await company('standard');
    expect(await isChatOpen(businessId)).toBe(true);
    expect(await isWebCallOpen(businessId)).toBe(true);
    expect((await getEntitlements(businessId)).features.phone).toBe(false);
  });
});

describe('chats', () => {
  it('included chats cost nothing, even with no credits', async () => {
    const { businessId, ticketId } = await company('standard');
    expect(await isChatOpen(businessId)).toBe(true);
    expect(await recordChat(businessId, { ticketId, language: 'en' })).toEqual({
      included: true,
      costMinor: 0,
    });
    expect((await getEntitlements(businessId)).used.chats).toBe(1);
  });

  it('beyond the allowance a chat costs 0.25 from credits, and pauses when they run out', async () => {
    const { businessId, ticketId } = await company('standard');
    await usedChats(businessId, ticketId, 300);
    // Allowance used, no credits: the chat is paused.
    expect(await isChatOpen(businessId)).toBe(false);
    await topUpByPlatform(platform, businessId, { amount: '0.50' });
    expect(await isChatOpen(businessId)).toBe(true);
    expect(await recordChat(businessId, { ticketId, language: 'ar' })).toEqual({
      included: false,
      costMinor: 25,
    });
    expect(await recordChat(businessId, { ticketId, language: 'en' })).toEqual({
      included: false,
      costMinor: 25,
    });
    const ent = await getEntitlements(businessId);
    expect(ent).toMatchObject({ balanceMinor: 0, chatBlocked: true });
    const ledger = await rawSql<{ kind: string; amount_minor: number }>(
      sql`select kind, amount_minor from wallet_ledger where business_id = ${businessId} and kind = 'chat_charge'`,
    );
    expect(ledger.map((l) => Number(l.amount_minor))).toEqual([-25, -25]);
  });
});

describe('voice minutes', () => {
  /** An ended call of `seconds`, as the voice service leaves it before charging. */
  async function endedCall(businessId: string, seconds: number) {
    const [row] = await rawSql<{ id: string }>(sql`
      insert into call_sessions (business_id, provider, channel, language, ended_at, duration_seconds)
      values (${businessId}, 'simulator', 'web', 'en', now(), ${seconds}) returning id`);
    return row!.id;
  }

  it('Premium includes 100 minutes; a call that crosses them is charged only for the rest', async () => {
    const { businessId } = await company('premium');
    // 98 minutes already used this period, with no credits: voice stays open.
    await endedCall(businessId, 98 * 60);
    expect((await getEntitlements(businessId)).voiceBlocked).toBe(false);
    await topUpByPlatform(platform, businessId, { amount: '10' });
    // A 4m30s call is 5 started minutes: 2 included, 3 charged at 1.00.
    const callId = await endedCall(businessId, 270);
    expect(await chargeVoice(businessId, { seconds: 270, callSessionId: callId })).toMatchObject({
      costMinor: 300,
    });
    const ent = await getEntitlements(businessId);
    expect(ent.used.voiceMinutes).toBe(103);
    expect(ent.balanceMinor).toBe(700);
  });

  it('a call inside the allowance costs nothing', async () => {
    const { businessId } = await company('premium');
    const callId = await endedCall(businessId, 125);
    expect(await chargeVoice(businessId, { seconds: 125, callSessionId: callId })).toEqual({
      costMinor: 0,
      ledgerId: null,
    });
  });
});
