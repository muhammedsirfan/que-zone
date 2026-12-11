import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  chargeVoice,
  listPlans,
  runBilling,
  startSubscription,
  suspend,
  topUpByPlatform,
  type Plan,
} from '@/server/services/billing';
import {
  getNavCounts,
  getSystemStatus,
  getVoiceSummary,
  listActivity,
  listAllInvoices,
} from '@/server/services/platform';
import { makePlatformContext } from '@/server/services/tenancy';
import { createTicket, listServiceTypes } from '@/server/services/tickets';
import { makeBusiness, makeUser, meteredPlanId, rawSql, sql } from '../fixtures';

/** M28: the super admin portal's lists across companies. */
const platform = makePlatformContext(randomUUID());
let starter: Plan;
let voice: Plan;

async function company(plan: () => Plan) {
  const businessId = await makeBusiness();
  const admin = await makeUser(businessId, 'admin');
  await startSubscription(platform, businessId, {
    planId: plan().id,
    bandId: plan().bands[0]!.id,
    trialDays: 0,
  });
  return { businessId, admin };
}

beforeAll(async () => {
  // Metering is checked on a plan with nothing included (M34).
  await meteredPlanId();
  const plans = await listPlans();
  starter = plans.find((p) => p.key === 'basic')!;
  voice = plans.find((p) => p.key === 'test_metered')!;
});

describe('all invoices', () => {
  it('lists every company’s invoices and tells due, overdue and paid apart', async () => {
    const late = await company(() => starter);
    const due = await company(() => starter);
    const { id: lateId } = await runBilling(platform, late.businessId);
    const { id: dueId } = await runBilling(platform, due.businessId);
    await rawSql(sql`update invoices set due_at = now() - interval '1 day' where id = ${lateId}`);
    await rawSql(sql`update invoices set due_at = now() + interval '5 days' where id = ${dueId}`);

    const ids = async (filter: Parameters<typeof listAllInvoices>[1]) =>
      (await listAllInvoices(platform, filter)).map((i) => i.id);
    expect(await ids('overdue')).toContain(lateId);
    expect(await ids('overdue')).not.toContain(dueId);
    expect(await ids('due')).toEqual(expect.arrayContaining([lateId, dueId]));
    expect(await ids('paid')).not.toContain(dueId);
    const row = (await listAllInvoices(platform)).find((i) => i.id === lateId)!;
    expect(row).toMatchObject({ status: 'overdue', businessId: late.businessId });
    expect(row.companyName).toBeTruthy();
    // The menu badge counts overdue invoices only.
    const counts = await getNavCounts(platform);
    expect(counts.invoicesDue).toBeGreaterThanOrEqual(1);
    expect(counts.companies).toBeGreaterThanOrEqual(2);
  });
});

describe('voice summary', () => {
  it('lists voice companies with this month’s calls and a low-balance flag', async () => {
    const withVoice = await company(() => voice);
    const without = await company(() => starter);
    await topUpByPlatform(platform, withVoice.businessId, { amount: '1' });
    await chargeVoice(withVoice.businessId, { seconds: 90 });
    const rows = await getVoiceSummary(platform);
    const row = rows.find((r) => r.company.id === withVoice.businessId)!;
    expect(row).toBeDefined();
    expect(rows.some((r) => r.company.id === without.businessId)).toBe(false);
    expect(row.company.balanceMinor).toBeLessThan(100);
    expect(row.low || row.blocked).toBe(true);
  });
});

describe('platform activity', () => {
  it('merges plan changes and platform payments, newest first, and filters by company and kind', async () => {
    const { businessId } = await company(() => voice);
    await topUpByPlatform(platform, businessId, { amount: '5' });
    await suspend(platform, businessId);

    const mine = await listActivity(platform, { businessId });
    expect(mine.map((r) => r.action)).toEqual(expect.arrayContaining(['suspended', 'topup', 'created']));
    expect(mine.every((r) => r.businessId === businessId)).toBe(true);
    expect(mine[0]!.occurredAt.getTime()).toBeGreaterThanOrEqual(mine.at(-1)!.occurredAt.getTime());
    expect(mine.find((r) => r.action === 'topup')).toMatchObject({ kind: 'wallet', amountMinor: 500 });

    const wallet = await listActivity(platform, { businessId, kind: 'wallet' });
    expect(wallet.every((r) => r.kind === 'wallet')).toBe(true);
    // Catalogue changes belong to no company, so a company filter leaves them out.
    expect(mine.some((r) => r.kind === 'catalogue')).toBe(false);
  });

  it('never carries customer or ticket text', async () => {
    const { businessId, admin } = await company(() => voice);
    const serviceTypeId = (await listServiceTypes(admin.actor))[0]!.id;
    await createTicket(admin.actor, {
      phone: '0507654399',
      fullName: 'Private Person Q',
      email: 'customer@example.com',
      serviceTypeId,
      items: [{ itemType: 'Laptop', brand: 'Acme', identifier: 'SN-SECRET-99', problem: 'Secret hinge' }],
    });
    const text = JSON.stringify([
      await listActivity(platform, { businessId }),
      await listAllInvoices(platform),
      await getVoiceSummary(platform),
    ]);
    for (const needle of ['Private Person Q', 'SN-SECRET-99', 'Secret hinge', '0507654399']) {
      expect(text).not.toContain(needle);
    }
  });
});

describe('system status', () => {
  it('reports what is set without showing secrets', async () => {
    const status = await getSystemStatus(platform);
    expect(status.database).toBe(true);
    expect(['smtp', 'log']).toContain(status.email);
    expect(status.appBaseUrl).toMatch(/^https?:\/\//);
    expect(JSON.stringify(status)).not.toMatch(/password|secret|key/i);
  });
});
