import { describe, expect, it } from 'vitest';
import {
  bandFor,
  bandsOverlap,
  callCharge,
  entitlements,
  includedSplit,
  periodFrom,
  type EntitlementInput,
} from './rules';

const band = (id: string, minStaff: number, maxStaff: number, isActive = true) => ({
  id,
  minStaff,
  maxStaff,
  monthlyPriceMinor: 100 * maxStaff,
  isActive,
});

describe('bands', () => {
  it('finds overlaps between active bands only', () => {
    expect(bandsOverlap([band('a', 1, 5), band('b', 6, 15)])).toBe(false);
    expect(bandsOverlap([band('a', 1, 5), band('b', 5, 15)])).toBe(true);
    expect(bandsOverlap([band('a', 1, 5), band('b', 3, 4, false)])).toBe(false);
  });

  it('picks the band for a staff count', () => {
    const bands = [band('a', 1, 5), band('b', 6, 15)];
    expect(bandFor(bands, 6)?.id).toBe('b');
    expect(bandFor(bands, 16)).toBeNull();
  });
});

describe('charges and periods', () => {
  it('charges per started minute (Q70)', () => {
    expect(callCharge(0, 50)).toBe(0);
    expect(callCharge(1, 50)).toBe(50);
    expect(callCharge(60, 50)).toBe(50);
    expect(callCharge(61, 50)).toBe(100);
  });

  it('a period is one calendar month', () => {
    expect(periodFrom('2026-12-10')).toEqual({ start: '2026-12-10', end: '2027-01-09' });
    expect(periodFrom('2026-01-31').end).toBe('2026-03-02');
  });
});

describe('entitlements', () => {
  const now = new Date('2026-12-10T12:00:00Z');
  const base: EntitlementInput = {
    now,
    subscription: {
      status: 'active',
      trialEndsAt: null,
      voiceBillingMode: 'prepaid',
      lowBalanceThresholdMinor: 5000,
      autoBlock: true,
      usageCapMinor: null,
    },
    features: { chat: false, voice: true, phone: false, reportsExport: true },
    maxStaff: 5,
    staffCount: 3,
    balanceMinor: 10000,
    unbilledUsageMinor: 0,
    hasOverdueInvoice: false,
  };

  it('a business with no subscription has no limits and no voice (Q101)', () => {
    expect(entitlements({ ...base, subscription: null })).toMatchObject({
      managed: false,
      status: 'active',
      staffLimit: null,
      voiceBlocked: true,
    });
  });

  it('warns about a low balance, and blocks voice at zero with auto-block', () => {
    expect(entitlements({ ...base, balanceMinor: 4000 }).warnings).toEqual(['low_balance']);
    const empty = entitlements({ ...base, balanceMinor: 0 });
    expect(empty.voiceBlocked).toBe(true);
    expect(empty.warnings).toEqual(['low_balance', 'voice_blocked']);
    const noBlock = { ...base.subscription!, autoBlock: false };
    expect(entitlements({ ...base, balanceMinor: 0, subscription: noBlock }).voiceBlocked).toBe(false);
  });

  it('blocks usage-based voice at the cap', () => {
    const usage = { ...base.subscription!, voiceBillingMode: 'usage', usageCapMinor: 1000 };
    expect(entitlements({ ...base, subscription: usage, unbilledUsageMinor: 999 }).voiceBlocked).toBe(false);
    expect(entitlements({ ...base, subscription: usage, unbilledUsageMinor: 1000 }).voiceBlocked).toBe(true);
  });

  it('trials: ending soon, then ended counts as past due', () => {
    const trial = (days: number) => ({
      ...base.subscription!,
      status: 'trialing',
      trialEndsAt: new Date(now.getTime() + days * 86_400_000),
    });
    expect(entitlements({ ...base, subscription: trial(10) }).warnings).toEqual([]);
    expect(entitlements({ ...base, subscription: trial(3) }).warnings).toEqual(['trial_ending']);
    expect(entitlements({ ...base, subscription: trial(-1) })).toMatchObject({
      status: 'past_due',
      warnings: ['trial_ended'],
    });
  });

  it('over the staff limit, overdue invoice, suspended, Starter plan and inactive', () => {
    expect(entitlements({ ...base, staffCount: 6 }).warnings).toContain('over_limit');
    expect(entitlements({ ...base, hasOverdueInvoice: true })).toMatchObject({
      status: 'past_due',
      warnings: ['payment_due'],
    });
    const suspended = entitlements({ ...base, subscription: { ...base.subscription!, status: 'suspended' } });
    expect(suspended).toMatchObject({ status: 'suspended', voiceBlocked: true });
    const starter = entitlements({
      ...base,
      features: { chat: false, voice: false, phone: false, reportsExport: false },
      balanceMinor: 0,
    });
    expect(starter.voiceBlocked).toBe(true);
    expect(starter.warnings).toEqual([]);
    expect(entitlements({ ...base, lastTicketAt: new Date('2026-11-01') }).warnings).toContain('inactive');
    expect(entitlements({ ...base, lastTicketAt: new Date('2026-12-05') }).warnings).not.toContain(
      'inactive',
    );
  });
});

describe('included use and credits (M34)', () => {
  it('splits a use into the part inside the allowance and the part charged', () => {
    expect(includedSplit(1, 0, 300)).toEqual({ included: 1, charged: 0 });
    expect(includedSplit(1, 300, 300)).toEqual({ included: 0, charged: 1 });
    expect(includedSplit(5, 98, 100)).toEqual({ included: 2, charged: 3 });
    expect(includedSplit(3, 0, 0)).toEqual({ included: 0, charged: 3 });
    expect(includedSplit(0, 0, 10)).toEqual({ included: 0, charged: 0 });
  });

  const now = new Date('2026-12-10T12:00:00Z');
  const standard: EntitlementInput = {
    now,
    subscription: {
      status: 'active',
      trialEndsAt: null,
      voiceBillingMode: 'prepaid',
      lowBalanceThresholdMinor: 5000,
      autoBlock: true,
      usageCapMinor: null,
    },
    features: { chat: true, voice: false, phone: false, reportsExport: true },
    included: { chats: 300, voiceMinutes: 0 },
    used: { chats: 10, voiceMinutes: 0 },
    maxStaff: 3,
    staffCount: 2,
    balanceMinor: 0,
    unbilledUsageMinor: 0,
    hasOverdueInvoice: false,
  };

  it('chat stays open at zero credit while included chats are left, with no warning', () => {
    const e = entitlements(standard);
    expect(e).toMatchObject({ chatBlocked: false, voiceBlocked: true });
    expect(e.warnings).toEqual([]);
  });

  it('chat pauses at zero credit once the included chats are used', () => {
    const e = entitlements({ ...standard, used: { chats: 300, voiceMinutes: 0 } });
    expect(e.chatBlocked).toBe(true);
    expect(e.warnings).toEqual(['low_balance', 'chat_blocked']);
    expect(
      entitlements({ ...standard, used: { chats: 300, voiceMinutes: 0 }, balanceMinor: 100 }).chatBlocked,
    ).toBe(false);
  });

  it('voice stays open at zero credit while included minutes are left (Premium)', () => {
    const premium = {
      ...standard,
      features: { chat: true, voice: true, phone: false, reportsExport: true },
      included: { chats: 300, voiceMinutes: 100 },
    };
    expect(entitlements({ ...premium, used: { chats: 0, voiceMinutes: 99 } }).voiceBlocked).toBe(false);
    expect(entitlements({ ...premium, used: { chats: 0, voiceMinutes: 100 } }).voiceBlocked).toBe(true);
  });

  it('Basic has neither chat nor voice, and no credit warnings', () => {
    const basic = entitlements({
      ...standard,
      features: { chat: false, voice: false, phone: false, reportsExport: false },
      included: { chats: 0, voiceMinutes: 0 },
    });
    expect(basic).toMatchObject({ chatBlocked: true, voiceBlocked: true, warnings: [] });
  });
});
