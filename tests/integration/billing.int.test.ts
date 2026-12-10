import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  changePlan,
  chargeVoice,
  extendTrial,
  getBillingView,
  getEntitlements,
  listInvoices,
  listPlans,
  reactivate,
  runBilling,
  saveBand,
  setVoiceSettings,
  startSubscription,
  suspend,
  topUp,
  topUpByPlatform,
  type Plan,
} from '@/server/services/billing';
import { getCompany, getOverview } from '@/server/services/platform';
import { makePlatformContext } from '@/server/services/tenancy';
import { createTicket, listServiceTypes } from '@/server/services/tickets';
import { createStaffUser } from '@/server/services/users';
import { makeBusiness, makeUser, meteredPlanId, rawSql, sql, type TestUser } from '../fixtures';

/** M20: plans, subscriptions, staff limits, the voice wallet, invoices and the platform's view. */
const platform = makePlatformContext(randomUUID());
let starter: Plan;
let voice: Plan;

beforeAll(async () => {
  // Metering is checked on a plan with nothing included (M34).
  await meteredPlanId();
  const plans = await listPlans();
  starter = plans.find((p) => p.key === 'basic')!;
  voice = plans.find((p) => p.key === 'test_metered')!;
});

async function company(plan: () => Plan, trialDays = 0, band = 0) {
  const businessId = await makeBusiness();
  const admin = await makeUser(businessId, 'admin');
  await startSubscription(platform, businessId, {
    planId: plan().id,
    bandId: plan().bands[band]!.id,
    trialDays,
  });
  return { businessId, admin };
}

describe('subscriptions', () => {
  it('starts a trial, writes the events and an audit row by the platform (Q71)', async () => {
    const { businessId } = await company(() => voice, 14);
    const ent = await getEntitlements(businessId);
    expect(ent).toMatchObject({ managed: true, status: 'trialing', staffLimit: 5 });
    // A voice plan starts with an empty wallet: it must be topped up before calls.
    expect(ent.warnings).toEqual(['low_balance', 'voice_blocked', 'chat_blocked']);
    const events = await rawSql<{ type: string }>(
      sql`select type from subscription_events where business_id = ${businessId}`,
    );
    expect(events.map((e) => e.type)).toEqual(['trial_started']);
    const audit = await rawSql<{ actor_type: string; action: string }>(
      sql`select actor_type, action from audit_log where business_id = ${businessId} and action like 'subscription.%'`,
    );
    expect(audit).toEqual([{ actor_type: 'platform', action: 'subscription.start' }]);
  });

  it('extends a trial, suspends and reactivates', async () => {
    const { businessId } = await company(() => starter, 2);
    expect((await getEntitlements(businessId)).warnings).toEqual(['trial_ending']);
    await extendTrial(platform, businessId, { days: 30 });
    expect((await getEntitlements(businessId)).warnings).toEqual([]);
    await suspend(platform, businessId);
    expect(await getEntitlements(businessId)).toMatchObject({ status: 'suspended', voiceBlocked: true });
    await reactivate(platform, businessId);
    expect((await getEntitlements(businessId)).status).toBe('active');
    // A paying company is not put back on a trial.
    await expect(extendTrial(platform, businessId, { days: 30 })).rejects.toMatchObject({
      code: 'QZ_NOT_TRIAL',
    });
  });

  it('a business without a subscription has no limits (Q101)', async () => {
    const ent = await getEntitlements(await makeBusiness());
    expect(ent).toMatchObject({ managed: false, status: 'active', staffLimit: null });
  });
});

describe('staff limit (spec §7, Q64)', () => {
  it('refuses a new staff member beyond the band; a downgrade is allowed but warns', async () => {
    const { businessId, admin } = await company(() => voice);
    for (let i = 0; i < 4; i++) await makeUser(businessId, 'reception');
    await expect(
      createStaffUser(admin.actor, {
        email: `x-${randomUUID()}@example.test`,
        displayName: 'X',
        roleKey: 'reception',
      }),
    ).rejects.toMatchObject({ code: 'QZ_PLAN_LIMIT' });

    await changePlan(platform, businessId, { planId: voice.id, bandId: voice.bands[1]!.id });
    await createStaffUser(admin.actor, {
      email: `y-${randomUUID()}@example.test`,
      displayName: 'Y',
      roleKey: 'reception',
    });
    await changePlan(platform, businessId, { planId: starter.id, bandId: starter.bands[0]!.id });
    const ent = await getEntitlements(businessId);
    // Basic's smallest band is 1 to 3 staff (M34).
    expect(ent).toMatchObject({ staffCount: 6, staffLimit: 3 });
    expect(ent.warnings).toContain('over_limit');
    expect(ent.features.voice).toBe(false);
  });
});

describe('voice wallet (Q107)', () => {
  it('admin tops up through the simulated gateway; reception may not', async () => {
    const { businessId, admin } = await company(() => voice);
    const reception = await makeUser(businessId, 'reception');
    const { balanceAfterMinor, paymentRef } = await topUp(admin.actor, { amount: '100' });
    expect(balanceAfterMinor).toBe(10_000);
    expect(paymentRef).toMatch(/^sim_/);
    await expect(topUp(reception.actor, { amount: '5' })).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
    await expect(getBillingView(reception.actor)).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
    const view = await getBillingView(admin.actor);
    expect(view.ledger.map((l) => l.kind)).toEqual(['topup']);
  });

  it('charges per started minute; parallel charges keep the balance right; blocks at zero', async () => {
    const { businessId } = await company(() => voice);
    await topUpByPlatform(platform, businessId, { amount: '5', note: 'bank transfer' });
    // Rate 1.00 a minute (default 100 fils since M34): ten 61-second calls cost 2.00 each.
    await Promise.all(Array.from({ length: 10 }, () => chargeVoice(businessId, { seconds: 61 })));
    const [wallet] = await rawSql<{ balance_minor: number }>(
      sql`select balance_minor from voice_wallets where business_id = ${businessId}`,
    );
    expect(Number(wallet!.balance_minor)).toBe(500 - 10 * 200);
    const ledger = await rawSql<{ n: number; last: number }>(sql`
      select count(*)::int as n, min(balance_after_minor)::int as last from wallet_ledger
      where business_id = ${businessId} and kind = 'call_charge'`);
    expect(ledger[0]).toEqual({ n: 10, last: -1500 });
    const ent = await getEntitlements(businessId);
    expect(ent.voiceBlocked).toBe(true);
    expect(ent.warnings).toEqual(expect.arrayContaining(['low_balance', 'voice_blocked']));
  });

  it('usage-based voice is billed on the invoice, up to the cap', async () => {
    const { businessId } = await company(() => voice);
    await setVoiceSettings(platform, businessId, {
      voiceBillingMode: 'usage',
      voiceRate: '1',
      lowBalanceThreshold: '0',
      autoBlock: 'on',
      usageCap: '3',
    });
    await chargeVoice(businessId, { seconds: 120 });
    expect((await getEntitlements(businessId)).voiceBlocked).toBe(false);
    await chargeVoice(businessId, { seconds: 30 });
    expect(await getEntitlements(businessId)).toMatchObject({ voiceBlocked: true, balanceMinor: 0 });

    await runBilling(platform, businessId);
    const [invoice] = await listInvoices(businessId);
    expect(invoice).toMatchObject({
      voiceUsageMinor: 300,
      subscriptionMinor: voice.bands[0]!.monthlyPriceMinor,
    });
    expect(invoice!.totalMinor).toBe(300 + voice.bands[0]!.monthlyPriceMinor);
    expect((await getEntitlements(businessId)).voiceBlocked).toBe(false);
  });
});

describe('invoices and plans', () => {
  it('an open invoice past its due date makes the company past due (Q104)', async () => {
    const { businessId } = await company(() => starter);
    const { id } = await runBilling(platform, businessId);
    await rawSql(sql`update invoices set due_at = now() - interval '1 day' where id = ${id}`);
    expect(await getEntitlements(businessId)).toMatchObject({
      status: 'past_due',
      warnings: ['payment_due'],
    });
    expect((await listInvoices(businessId))[0]!.status).toBe('overdue');
  });

  it('refuses a band that overlaps another band of the plan', async () => {
    await expect(
      saveBand(platform, { planId: starter.id, minStaff: 3, maxStaff: 8, monthlyPrice: '1', isActive: 'on' }),
    ).rejects.toMatchObject({ code: 'QZ_BAND_OVERLAP' });
  });
});

describe('the platform sees aggregates only (spec §8 privacy rule)', () => {
  let admin: TestUser;
  const secret = {
    name: `Zelda Quixote ${randomUUID().slice(0, 6)}`,
    problem: 'Secret smoke from the hinge',
  };

  beforeAll(async () => {
    ({ admin } = await company(() => voice));
    const serviceTypeId = (await listServiceTypes(admin.actor))[0]!.id;
    await createTicket(admin.actor, {
      phone: '0507654321',
      fullName: secret.name,
      email: 'zelda@example.test',
      serviceTypeId,
      items: [{ itemType: 'Laptop', brand: 'Acme', identifier: 'SN-PRIVATE-77', problem: secret.problem }],
      intakeNote: 'Internal: customer is a VIP',
    });
  });

  it('counts the ticket but never shows customer, item, problem or note text', async () => {
    const overview = await getOverview(platform);
    const row = overview.companies.find((c) => c.id === admin.actor.businessId)!;
    expect(row).toMatchObject({ ticketsThisMonth: 1, openTickets: 1, staffCount: 1 });
    const detail = await getCompany(platform, admin.actor.businessId);
    for (const text of [JSON.stringify(overview), JSON.stringify(detail)]) {
      for (const needle of [
        secret.name,
        secret.problem,
        '0507654321',
        '+971507654321',
        'zelda@',
        'SN-PRIVATE',
        'VIP',
      ]) {
        expect(text).not.toContain(needle);
      }
    }
  });

  it('MRR counts paying companies only (Q103)', async () => {
    const overview = await getOverview(platform);
    const paying = overview.companies.filter((c) => c.status === 'active' || c.status === 'past_due');
    expect(overview.mrrMinor).toBe(paying.reduce((s, c) => s + (c.subscription?.monthlyPriceMinor ?? 0), 0));
  });
});
