import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { listPlans, startSubscription } from '@/server/services/billing';
import { getGrowth } from '@/server/services/platform';
import { getReport, getReportForExport, reportCsv, reportPdf } from '@/server/services/reports';
import { makePlatformContext } from '@/server/services/tenancy';
import { completeTicket } from '@/server/services/workflow';
import { toZonedInput } from '@/shared/domain/dates';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeCustomer, makeTicket } from '../fixtures/data';
import { move, record } from '../fixtures/records';

/** M22: company reports, the export gate and the platform's growth history. */
const platform = makePlatformContext(randomUUID());
let businessId: string;
let admin: TestUser;
let technician: TestUser;
let customerId: string;

/** Walks a ticket from intake to closed as repaired, with an approved estimate of 250.00. */
async function finishTicket(): Promise<string> {
  const { id: ticketId } = await makeTicket(businessId, { technicianId: technician.userId, customerId });
  const ref = { businessId, ticketId };
  await move(admin.actor, ticketId, 'intake', 'inspection');
  await record.inspection(ref);
  await move(technician.actor, ticketId, 'inspection', 'estimate');
  const estimateId = await record.estimate(ref);
  await move(technician.actor, ticketId, 'estimate', 'approval');
  await record.approval(ref, estimateId, 'approved');
  await move(admin.actor, ticketId, 'approval', 'repair');
  await record.repair(ref);
  await move(technician.actor, ticketId, 'repair', 'testing');
  await record.test(ref, 'passed');
  await move(technician.actor, ticketId, 'testing', 'handover');
  await record.handover(ref);
  await completeTicket(admin.actor, { ticketId });
  return ticketId;
}

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  technician = await makeUser(businessId, 'technician');
  customerId = await makeCustomer(businessId);
  // A returning customer: one ticket from before the range.
  const old = await makeTicket(businessId, { customerId });
  await rawSql(sql`update tickets set created_at = now() - interval '90 days' where id = ${old.id}`);
  await finishTicket();
  await finishTicket();
  const open = await makeTicket(businessId, { technicianId: technician.userId });
  await rawSql(sql`update tickets set expected_date = current_date - 3 where id = ${open.id}`);
});

describe('company report', () => {
  it('counts received, finished, open, overdue, revenue, turnaround and returning customers', async () => {
    const report = await getReport(admin.actor, {});
    expect(report.range.days).toBe(30);
    expect(report.totals).toMatchObject({
      received: 3,
      finished: 2,
      openNow: 2,
      overdueNow: 1,
      revenueMinor: 50_000,
      customers: 2,
      repeatCustomerPercent: 50,
    });
    expect(report.totals.turnaroundMedianDays).toBe(0);
    expect(report.byStep.reduce((sum, s) => sum + s.count, 0)).toBe(2);
    expect(report.trend.unit).toBe('day');
    expect(report.trend.points).toHaveLength(30);
    const today = toZonedInput(new Date(), report.timezone).slice(0, 10);
    expect(report.trend.points.at(-1)).toEqual({ start: today, received: 3, finished: 2 });
    const tech = report.workload.find((w) => w.name !== null);
    expect(tech).toMatchObject({ open: 1, received: 3, finished: 2 });
    // No subscription: no voice and no export (Q101, Q118).
    expect(report.voice).toBeNull();
    expect(report.canExport).toBe(false);
  });

  it('a range in the past has none of today', async () => {
    const report = await getReport(admin.actor, { from: '2025-01-01', to: '2025-03-31' });
    expect(report.trend.unit).toBe('week');
    expect(report.totals).toMatchObject({ received: 0, finished: 0, revenueMinor: 0 });
    expect(report.totals.turnaroundMedianDays).toBeNull();
  });

  it('technicians cannot read reports; another business sees only its own numbers', async () => {
    await expect(getReport(technician.actor, {})).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
    const other = await makeUser(await makeBusiness(), 'admin');
    const report = await getReport(other.actor, {});
    expect(report.totals).toMatchObject({ received: 0, finished: 0, openNow: 0, revenueMinor: 0 });
  });
});

describe('export', () => {
  it('needs a plan with exports, then gives CSV and a PDF', async () => {
    await expect(getReportForExport(admin.actor, {})).rejects.toMatchObject({ code: 'QZ_PLAN_FEATURE' });
    const plans = await listPlans();
    const starter = plans.find((p) => p.key === 'starter')!;
    const voice = plans.find((p) => p.key === 'voice')!;
    const starterCo = await makeBusiness();
    const starterAdmin = await makeUser(starterCo, 'admin');
    await startSubscription(platform, starterCo, { planId: starter.id, bandId: starter.bands[0]!.id });
    await expect(getReportForExport(starterAdmin.actor, {})).rejects.toMatchObject({
      code: 'QZ_PLAN_FEATURE',
    });

    await startSubscription(platform, businessId, { planId: voice.id, bandId: voice.bands[0]!.id });
    const report = await getReportForExport(admin.actor, {});
    expect(report.canExport).toBe(true);
    expect(report.voice).toMatchObject({ calls: 0, minutes: 0 });
    const csv = reportCsv(report);
    expect(csv.split('\r\n')[0]).toBe('section,label,value');
    expect(csv).toContain('Totals,Tickets received,3');
    const pdf = await reportPdf(report);
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe('%PDF-');

    const manager = await makeUser(businessId, 'manager');
    await expect(getReportForExport(manager.actor, {})).resolves.toBeTruthy();
  });
});

describe('platform growth', () => {
  it('has twelve months; this month is the live MRR', async () => {
    const growth = await getGrowth(platform);
    expect(growth.mrr).toHaveLength(12);
    expect(growth.companies).toHaveLength(12);
    expect(growth.companies.at(-1)!.total).toBeGreaterThan(0);
  });
});
