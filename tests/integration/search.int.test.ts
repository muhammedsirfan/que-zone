import { beforeAll, describe, expect, it } from 'vitest';
import { hit } from '@/server/services/ratelimit';
import { dashboardCounts, searchTickets } from '@/server/services/search';
import { withSystem } from '@/server/db/system';
import { toZonedInput } from '@/shared/domain/dates';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move } from '../fixtures/records';

let businessId: string;
let admin: TestUser;
let technician: TestUser;
/** Assigned to the technician, in inspection, on hold, overdue, created 5 March 23:30 in Dubai. */
let held: string;
/** Unassigned, at intake, created in January. */
let plain: string;
/** Cancelled, with an expected date in the past. */
let cancelled: string;

const ids = async (user: TestUser, filter: Record<string, unknown>) =>
  (await searchTickets(user.actor, filter)).tickets.map((t) => t.id);

const created = (ticketId: string, at: string) =>
  rawSql(sql`update tickets set created_at = ${at}::timestamptz where id = ${ticketId}`);

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  technician = await makeUser(businessId, 'technician');

  held = (await makeTicket(businessId, { technicianId: technician.userId })).id;
  plain = (await makeTicket(businessId)).id;
  cancelled = (await makeTicket(businessId)).id;

  await move(admin.actor, held, 'intake', 'inspection');
  await rawSql(sql`update tickets set expected_date = '2026-01-10' where id in (${held}, ${cancelled})`);
  await move(admin.actor, cancelled, 'intake', 'cancelled', { reason: 'x' });
  const { setHold } = await import('@/server/services/workflow');
  const [row] = await rawSql<{ version: number }>(sql`select version from tickets where id = ${held}`);
  await setHold(admin.actor, { ticketId: held, reason: 'waiting_parts', expectedVersion: row!.version });

  await created(held, '2026-03-05T19:30:00Z');
  await created(plain, '2026-01-15T08:00:00Z');
  await created(cancelled, '2026-01-15T08:00:00Z');
  await rawSql(sql`update customers set phone_e164 = '+971501234567'
                   where id = (select customer_id from tickets where id = ${plain})`);
});

describe('searching tickets', () => {
  it('lists the newest first', async () => {
    expect(await ids(admin, {})).toEqual([cancelled, plain, held]);
  });

  it('finds by ticket number in any of its forms', async () => {
    for (const q of ['T-1', 't1', '000001', '1']) {
      expect(await ids(admin, { q }), q).toContain(held);
      expect(await ids(admin, { q }), q).not.toContain(plain);
    }
  });

  it('finds by phone, written locally, internationally or by its last digits', async () => {
    for (const q of ['050 123 4567', '+971501234567', '4567']) {
      expect(await ids(admin, { q }), q).toEqual([plain]);
    }
    expect(await ids(admin, { q: 'laptop' })).toEqual([]);
  });

  it('filters by stage, technician, hold, open and overdue, alone and together', async () => {
    expect(await ids(admin, { stage: 'inspection' })).toEqual([held]);
    expect(await ids(admin, { technician: technician.userId })).toEqual([held]);
    expect(await ids(admin, { hold: true })).toEqual([held]);
    // Awaiting parts is a hold with that reason, and the summary says why it is held (M17).
    expect(await ids(admin, { parts: true })).toEqual([held]);
    expect((await searchTickets(admin.actor, { parts: true })).tickets[0]?.holdReason).toBe('waiting_parts');
    expect(await ids(admin, { parts: true, stage: 'intake' })).toEqual([]);
    expect(await ids(admin, { open: true })).toEqual([plain, held]);
    // A cancelled ticket is closed, so it is never overdue.
    expect(await ids(admin, { overdue: true })).toEqual([held]);
    expect(await ids(admin, { stage: 'intake', open: true })).toEqual([plain]);
    expect(await ids(admin, { stage: 'intake', hold: true })).toEqual([]);
    // Nobody is working on it yet (M27).
    expect(await ids(admin, { unassigned: true, open: true })).toEqual([plain]);
  });

  it('reads the date range as days of the business time zone', async () => {
    // 23:30 on 5 March in Dubai.
    expect(await ids(admin, { from: '2026-03-05', to: '2026-03-05' })).toEqual([held]);
    expect(await ids(admin, { from: '2026-03-06' })).toEqual([]);
    expect(await ids(admin, { to: '2026-03-04' })).toEqual([cancelled, plain]);
  });

  it('puts a ticket taken in after midnight on the local day, not the UTC one', async () => {
    const other = await makeBusiness();
    const boss = await makeUser(other, 'admin');
    const night = (await makeTicket(other)).id;
    // 01:30 on 6 March in Dubai is still 5 March in UTC.
    await created(night, '2026-03-05T21:30:00Z');
    expect(await ids(boss, { from: '2026-03-06', to: '2026-03-06' })).toEqual([night]);
    expect(await ids(boss, { to: '2026-03-05' })).toEqual([]);
  });

  it('shows a technician only assigned tickets', async () => {
    expect(await ids(technician, {})).toEqual([held]);
    expect(await ids(technician, { q: '4567' })).toEqual([]);
  });

  it('pages by 25 without gaps or repeats, even for tickets created at the same moment', async () => {
    const other = await makeBusiness();
    const boss = await makeUser(other, 'admin');
    for (let i = 0; i < 28; i += 1) await makeTicket(other);
    await rawSql(sql`update tickets set created_at = now() where business_id = ${other}`);

    const first = await searchTickets(boss.actor, {});
    expect(first.tickets).toHaveLength(25);
    const second = await searchTickets(boss.actor, { before: first.nextBefore! });
    expect(second.tickets).toHaveLength(3);
    expect(second.nextBefore).toBeNull();
    expect(new Set([...first.tickets, ...second.tickets].map((t) => t.id)).size).toBe(28);
  }, 60_000);
});

describe('dashboard counts', () => {
  const stageCounts = (counts: Awaited<ReturnType<typeof dashboardCounts>>) =>
    Object.fromEntries(counts.stages.filter((s) => s.count > 0).map((s) => [s.key, s.count]));

  it('counts open tickets once per step, whatever their service type', async () => {
    const counts = await dashboardCounts(admin.actor);
    expect(stageCounts(counts)).toEqual({ intake: 1, inspection: 1 });
    expect(counts.stages.map((s) => s.key)).toEqual([
      'intake',
      'inspection',
      'estimate',
      'approval',
      'repair',
      'testing',
      'handover',
    ]);
    expect(counts).toMatchObject({ mine: 0, onHold: 1, overdue: 1 });
  });

  it('counts only assigned tickets for a technician', async () => {
    const counts = await dashboardCounts(technician.actor);
    expect(stageCounts(counts)).toEqual({ inspection: 1 });
    expect(counts).toMatchObject({ mine: 1, onHold: 1, overdue: 1 });
  });

  it('counts the day, the week and the work nobody has picked up (M27)', async () => {
    const other = await makeBusiness();
    const boss = await makeUser(other, 'admin');
    const tech = await makeUser(other, 'technician');
    await makeTicket(other);
    const old = (await makeTicket(other, { technicianId: tech.userId })).id;
    const doneNow = (await makeTicket(other)).id;
    const doneBefore = (await makeTicket(other)).id;
    const cancelledNow = (await makeTicket(other)).id;
    await created(old, '2026-01-15T08:00:00Z');
    await move(boss.actor, cancelledNow, 'intake', 'cancelled', { reason: 'x' });
    // Closed this week and last week, written straight to the rows: the workflow path is tested elsewhere.
    await withSystem(async (tx) => {
      await tx.execute(sql`select set_config('qz.engine', 'on', true)`);
      await tx.execute(
        sql`update tickets set closed_at = now(), resolution = 'repaired' where id = ${doneNow}`,
      );
      await tx.execute(sql`update tickets set closed_at = now() - interval '7 days', resolution = 'repaired'
                            where id = ${doneBefore}`);
    });
    const counts = await dashboardCounts(boss.actor);
    expect(counts).toMatchObject({ doneThisWeek: 1, doneLastWeek: 1, unassigned: 1, waitingParts: 0 });
    // Taken in today: everything but the January one, whether open or not.
    expect(counts.receivedToday).toBe(4);
    expect((await dashboardCounts(tech.actor)).unassigned).toBe(0);
    expect((await dashboardCounts(admin.actor)).waitingParts).toBe(1);
  });

  it('knows when each ticket entered the step it is at', async () => {
    const { enteredStepAt } = await import('@/server/services/workflow');
    const before = Date.now();
    const other = await makeBusiness();
    const boss = await makeUser(other, 'admin');
    const moved = (await makeTicket(other)).id;
    const waiting = (await makeTicket(other)).id;
    await move(boss.actor, moved, 'intake', 'cancelled', { reason: 'x' });
    const at = await enteredStepAt(boss.actor, [moved, waiting, held]);
    expect(at.get(moved)!.getTime()).toBeGreaterThanOrEqual(before - 5_000);
    // Still at the first step: the moment it was taken in, before the other one moved.
    expect(at.get(waiting)!.getTime()).toBeLessThan(at.get(moved)!.getTime());
    // Another company's ticket is not read.
    expect(at.has(held)).toBe(false);
    expect(await enteredStepAt(boss.actor, [])).toEqual(new Map());
  });

  it('is not overdue on the expected day itself', async () => {
    const today = toZonedInput(new Date(), 'Asia/Dubai').slice(0, 10);
    await rawSql(sql`update tickets set expected_date = ${today} where id = ${plain}`);
    expect((await dashboardCounts(admin.actor)).overdue).toBe(1);
  });
});

describe('rate limit', () => {
  it('refuses calls over the limit', async () => {
    const key = `test:${businessId}`;
    await hit(key, { max: 2, windowSec: 60 });
    await hit(key, { max: 2, windowSec: 60 });
    await expect(hit(key, { max: 2, windowSec: 60 })).rejects.toMatchObject({ code: 'QZ_RATE_LIMIT' });
  });
});
