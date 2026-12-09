import { beforeAll, describe, expect, it } from 'vitest';
import {
  correctRecord,
  createEstimate,
  listRecords,
  recordApproval,
  recordHandover,
  recordInspection,
  recordRepair,
  recordTestResult,
  setHandoverCheck,
} from '@/server/services/records';
import { getTimeline } from '@/server/services/tickets';
import { getAvailableTransitions } from '@/server/services/workflow';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move } from '../fixtures/records';

let businessId: string;
let admin: TestUser;
let manager: TestUser;
let reception: TestUser;
let technician: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  manager = await makeUser(businessId, 'manager');
  reception = await makeUser(businessId, 'reception');
  technician = await makeUser(businessId, 'technician');
});

/** Every item is handed back before the ticket can close (M17). */
async function tickAll(ticketId: string) {
  for (const item of (await listRecords(reception.actor, ticketId)).handoverItems)
    await setHandoverCheck(reception.actor, { ticketId, itemId: item.id, checked: true });
}

const decidedAt = '2026-03-05T10:00';
const newTicket = () => makeTicket(businessId, { technicianId: technician.userId });

/** A ticket moved to the inspection step. */
async function atInspection() {
  const { id } = await newTicket();
  await move(admin.actor, id, 'intake', 'inspection');
  return id;
}
async function atEstimate() {
  const id = await atInspection();
  await recordInspection(technician.actor, { ticketId: id, findings: 'Board fault' });
  await move(technician.actor, id, 'inspection', 'estimate');
  return id;
}
const approve = (ticketId: string, estimateId: string, extra: Record<string, unknown> = {}) => ({
  ticketId,
  estimateId,
  decision: 'approved',
  decidedByName: 'Sam Customer',
  decidedAt,
  ...extra,
});

/** A ticket waiting at the approval step with one estimate. */
async function atApproval() {
  const id = await atEstimate();
  const estimate = await createEstimate(technician.actor, { ticketId: id, amount: '250', currency: 'AED' });
  await move(technician.actor, id, 'estimate', 'approval');
  return { ticketId: id, estimateId: estimate.id };
}
async function atRepair() {
  const { ticketId, estimateId } = await atApproval();
  await recordApproval(
    reception.actor,
    approve(ticketId, estimateId, { then: { toStageKey: 'repair', expectedFromStageKey: 'approval' } }),
  );
  return ticketId;
}
async function atTesting() {
  const ticketId = await atRepair();
  await recordRepair(technician.actor, { ticketId, notes: 'Replaced the port' });
  await move(technician.actor, ticketId, 'repair', 'testing');
  return ticketId;
}

const count = async (table: 'approvals' | 'estimates', ticketId: string) => {
  const [row] = await rawSql<{ n: number }>(
    sql`select count(*)::int as n from ${sql.identifier(table)} where ticket_id = ${ticketId}`,
  );
  return row!.n;
};
const stageOf = async (ticketId: string) => {
  const [row] = await rawSql<{ key: string }>(
    sql`select s.key from tickets t join workflow_stages s on s.id = t.stage_id where t.id = ${ticketId}`,
  );
  return row!.key;
};

describe('inspection and estimate', () => {
  it('stores who recorded what, in minor units, and unblocks the next step', async () => {
    const id = await atInspection();
    await recordInspection(technician.actor, { ticketId: id, findings: 'Cracked hinge' });
    await move(technician.actor, id, 'inspection', 'estimate');
    await createEstimate(technician.actor, {
      ticketId: id,
      amount: '199.50',
      currency: 'AED',
      notes: 'Part',
    });

    const records = await listRecords(manager.actor, id);
    expect(records.inspection.current).toMatchObject({
      findings: 'Cracked hinge',
      byName: 'Test technician',
    });
    expect(records.estimate.current).toMatchObject({ amountMinor: 19950, currency: 'AED', notes: 'Part' });
    const next = await getAvailableTransitions(technician.actor, id);
    expect(next.find((t) => t.toStageKey === 'approval')?.enabled).toBe(true);
  });

  it('keeps the original when corrected, and only the current one can be corrected', async () => {
    const id = await atEstimate();
    const first = await createEstimate(technician.actor, { ticketId: id, amount: '100', currency: 'AED' });
    await correctRecord(manager.actor, 'estimates', first.id, { amount: '120', currency: 'AED' });

    const { estimate } = await listRecords(manager.actor, id);
    expect(estimate.current?.amountMinor).toBe(12000);
    expect(estimate.previous.map((e) => e.amountMinor)).toEqual([10000]);
    await expect(
      correctRecord(manager.actor, 'estimates', first.id, { amount: '130', currency: 'AED' }),
    ).rejects.toMatchObject({ code: 'QZ_RECORD_SUPERSEDED' });
    expect(await count('estimates', id)).toBe(2);
  });

  it('appears in the ticket history', async () => {
    const id = await atInspection();
    const first = await recordInspection(technician.actor, { ticketId: id, findings: 'A' });
    await correctRecord(technician.actor, 'inspections', first.id, { findings: 'B' });
    const types = (await getTimeline(admin.actor, id)).map((e) => e.type);
    expect(types).toEqual(['created', 'stage_changed', 'inspectionRecorded', 'inspectionCorrected']);
  });

  it('refuses records and corrections on a closed ticket', async () => {
    const id = await atInspection();
    const first = await recordInspection(technician.actor, { ticketId: id, findings: 'A' });
    await move(admin.actor, id, 'inspection', 'cancelled', { reason: 'No longer wanted' });
    await expect(recordInspection(admin.actor, { ticketId: id, findings: 'B' })).rejects.toMatchObject({
      code: 'QZ_TICKET_CLOSED',
    });
    await expect(
      correctRecord(admin.actor, 'inspections', first.id, { findings: 'B' }),
    ).rejects.toMatchObject({ code: 'QZ_TICKET_CLOSED' });
  });
});

describe('approval', () => {
  it('must reference the latest estimate', async () => {
    const { ticketId, estimateId } = await atApproval();
    const newer = await createEstimate(manager.actor, { ticketId, amount: '300', currency: 'AED' });
    await expect(recordApproval(reception.actor, approve(ticketId, estimateId))).rejects.toMatchObject({
      code: 'QZ_ESTIMATE_OUTDATED',
    });
    expect(await count('approvals', ticketId)).toBe(0);
    await recordApproval(reception.actor, approve(ticketId, newer.id));
    expect(await count('approvals', ticketId)).toBe(1);
  });

  it('stores the decision time as the wall time of the business', async () => {
    const { ticketId, estimateId } = await atApproval();
    await recordApproval(reception.actor, approve(ticketId, estimateId));
    const { approval } = await listRecords(admin.actor, ticketId);
    expect(approval.current?.decidedAt.toISOString()).toBe('2026-03-05T06:00:00.000Z');
    expect(approval.current).toMatchObject({ decision: 'approved', decidedByName: 'Sam Customer' });
  });

  it('records and moves in one go, then delivers the events', async () => {
    const { ticketId, estimateId } = await atApproval();
    await recordApproval(
      reception.actor,
      approve(ticketId, estimateId, { then: { toStageKey: 'repair', expectedFromStageKey: 'approval' } }),
    );
    expect(await stageOf(ticketId)).toBe('repair');
    const rows = await rawSql<{ type: string; dispatched: boolean }>(
      sql`select type, dispatched_at is not null as dispatched from events
          where aggregate_id = ${ticketId} and type in ('estimate.approved', 'ticket.stage_changed')
          and payload ->> 'to' is distinct from 'approval'`,
    );
    expect(rows.map((r) => r.type)).toContain('estimate.approved');
    expect(rows.every((r) => r.dispatched)).toBe(true);
  });

  it('saves nothing when the move is refused', async () => {
    const { ticketId, estimateId } = await atApproval();
    const rejected = approve(ticketId, estimateId, {
      decision: 'rejected',
      then: { toStageKey: 'repair', expectedFromStageKey: 'approval' },
    });
    await expect(recordApproval(reception.actor, rejected)).rejects.toMatchObject({
      code: 'QZ_GUARD_FAILED',
    });
    expect(await count('approvals', ticketId)).toBe(0);
    expect(await stageOf(ticketId)).toBe('approval');
    const events = await rawSql(
      sql`select 1 from events where aggregate_id = ${ticketId} and type = 'estimate.rejected'`,
    );
    expect(events).toEqual([]);
  });

  it('records nothing twice when the same screen is sent again', async () => {
    const { ticketId, estimateId } = await atApproval();
    const input = approve(ticketId, estimateId, {
      then: { toStageKey: 'repair', expectedFromStageKey: 'approval' },
    });
    await recordApproval(reception.actor, input);
    await expect(recordApproval(reception.actor, input)).rejects.toMatchObject({ code: 'QZ_WRONG_STEP' });
    expect(await count('approvals', ticketId)).toBe(1);
  });

  it('refuses a screen that is out of date', async () => {
    const { ticketId, estimateId } = await atApproval();
    const stale = approve(ticketId, estimateId, {
      then: { toStageKey: 'repair', expectedFromStageKey: 'approval', expectedVersion: 1 },
    });
    await expect(recordApproval(reception.actor, stale)).rejects.toMatchObject({ code: 'QZ_STALE' });
    expect(await count('approvals', ticketId)).toBe(0);
  });

  it('cancels with a reason after a rejection', async () => {
    const { ticketId, estimateId } = await atApproval();
    await recordApproval(
      reception.actor,
      approve(ticketId, estimateId, {
        decision: 'rejected',
        then: { toStageKey: 'cancelled', expectedFromStageKey: 'approval', reason: 'Too expensive' },
      }),
    );
    expect(await stageOf(ticketId)).toBe('cancelled');
  });

  it('says which decision a move needs', async () => {
    const { ticketId } = await atApproval();
    const moves = await getAvailableTransitions(reception.actor, ticketId);
    expect(moves.map((t) => [t.toStageKey, t.needs])).toEqual([
      ['repair', 'approved'],
      ['handover', 'rejected'],
      ['cancelled', null],
    ]);
  });
});

const toHandover = { toStageKey: 'handover', expectedFromStageKey: 'testing' };
const collected = { collectedByName: 'Sam Customer', collectedAt: '2026-03-06T17:00' };

describe('a record belongs to its step', () => {
  it('says "not found" for a record id that is not one', async () => {
    await expect(
      correctRecord(admin.actor, 'inspections', 'nonsense', { findings: 'x' }),
    ).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
  });

  it('is neither added nor changed at another step', async () => {
    const { ticketId, estimateId } = await atApproval();
    await recordApproval(
      reception.actor,
      approve(ticketId, estimateId, { then: { toStageKey: 'repair', expectedFromStageKey: 'approval' } }),
    );
    const wrongStep = { code: 'QZ_WRONG_STEP' };
    await expect(
      createEstimate(manager.actor, { ticketId, amount: '900', currency: 'AED' }),
    ).rejects.toMatchObject(wrongStep);
    await expect(
      correctRecord(manager.actor, 'estimates', estimateId, { amount: '900', currency: 'AED' }),
    ).rejects.toMatchObject(wrongStep);
    await expect(recordTestResult(technician.actor, { ticketId, outcome: 'passed' })).rejects.toMatchObject(
      wrongStep,
    );
    await expect(recordHandover(reception.actor, { ticketId, ...collected })).rejects.toMatchObject(
      wrongStep,
    );
    const records = await listRecords(manager.actor, ticketId);
    expect(records.estimate.canChange).toBe(false);
    expect(records.canAdd).toMatchObject({ estimate: false, repair: true, test: false });
  });
});

describe('repair, testing and handover', () => {
  it('starts a new round after a failed test and keeps the earlier one unchanged', async () => {
    const ticketId = await atTesting();
    const failed = await recordTestResult(technician.actor, {
      ticketId,
      outcome: 'failed',
      notes: 'Still no charge',
      then: { toStageKey: 'repair', expectedFromStageKey: 'testing' },
    });

    let records = await listRecords(technician.actor, ticketId);
    expect(records.repair.map((r) => r.thisRound)).toEqual([false]);
    await expect(
      correctRecord(technician.actor, 'repair_entries', records.repair[0]!.current.id, { notes: 'x' }),
    ).rejects.toMatchObject({ code: 'QZ_WRONG_STEP' });

    await recordRepair(technician.actor, { ticketId, notes: 'Resoldered' });
    await move(technician.actor, ticketId, 'repair', 'testing');
    await expect(
      correctRecord(technician.actor, 'test_results', failed.id, { outcome: 'passed' }),
    ).rejects.toMatchObject({ code: 'QZ_WRONG_STEP' });
    await recordTestResult(technician.actor, { ticketId, outcome: 'passed', then: toHandover });

    records = await listRecords(technician.actor, ticketId);
    // Newest first. Two separate tests, not one test with an earlier version.
    expect(records.test.map((r) => [r.current.outcome, r.previous.length])).toEqual([
      ['passed', 0],
      ['failed', 0],
    ]);
    expect(records.repair.map((r) => r.current.notes)).toEqual(['Resoldered', 'Replaced the port']);
    expect(await stageOf(ticketId)).toBe('handover');
  });

  it('can change a repair entry or test result of the current round', async () => {
    const ticketId = await atRepair();
    const entry = await recordRepair(technician.actor, { ticketId, notes: 'Replced the port' });
    await correctRecord(technician.actor, 'repair_entries', entry.id, { notes: 'Replaced the port' });
    const second = await recordRepair(technician.actor, { ticketId, notes: 'Cleaned the fan' });
    const { repair } = await listRecords(technician.actor, ticketId);
    expect(repair.map((r) => [r.current.notes, r.previous.length, r.canChange])).toEqual([
      ['Cleaned the fan', 0, true],
      ['Replaced the port', 1, true],
    ]);
    await expect(
      correctRecord(technician.actor, 'repair_entries', entry.id, { notes: 'y' }),
    ).rejects.toMatchObject({ code: 'QZ_RECORD_SUPERSEDED' });
    expect(second.id).toBeTruthy();
  });

  it('saves no test result when the move is refused', async () => {
    const ticketId = await atTesting();
    await expect(
      recordTestResult(technician.actor, { ticketId, outcome: 'failed', then: toHandover }),
    ).rejects.toMatchObject({ code: 'QZ_GUARD_FAILED' });
    expect((await listRecords(technician.actor, ticketId)).test).toEqual([]);
  });

  it('closes the ticket at handover and delivers the events', async () => {
    const ticketId = await atTesting();
    await recordTestResult(technician.actor, { ticketId, outcome: 'passed', then: toHandover });
    await tickAll(ticketId);
    await recordHandover(reception.actor, { ticketId, ...collected, notes: 'Charger returned' });

    const [row] = await rawSql<{ closed: boolean; resolution: string }>(
      sql`select closed_at is not null as closed, resolution from tickets where id = ${ticketId}`,
    );
    expect(row).toEqual({ closed: true, resolution: 'repaired' });
    const events = await rawSql<{ type: string; dispatched: boolean }>(
      sql`select type, dispatched_at is not null as dispatched from events
          where aggregate_id = ${ticketId} and type in ('ticket.handed_over', 'ticket.closed')`,
    );
    expect(events.map((e) => e.type).sort()).toEqual(['ticket.closed', 'ticket.handed_over']);
    expect(events.every((e) => e.dispatched)).toBe(true);
    const { handover } = await listRecords(admin.actor, ticketId);
    expect(handover[0]?.current.collectedAt.toISOString()).toBe('2026-03-06T13:00:00.000Z');
    expect((await getTimeline(admin.actor, ticketId)).slice(-2).map((e) => e.type)).toEqual([
      'handedOver',
      'closed',
    ]);
    await expect(recordHandover(reception.actor, { ticketId, ...collected })).rejects.toMatchObject({
      code: 'QZ_TICKET_CLOSED',
    });
  });

  it('returns a rejected item without repair', async () => {
    const { ticketId, estimateId } = await atApproval();
    await recordApproval(
      reception.actor,
      approve(ticketId, estimateId, {
        decision: 'rejected',
        then: { toStageKey: 'handover', expectedFromStageKey: 'approval' },
      }),
    );
    await tickAll(ticketId);
    await recordHandover(reception.actor, { ticketId, ...collected });
    const [row] = await rawSql<{ resolution: string }>(
      sql`select resolution from tickets where id = ${ticketId} and closed_at is not null`,
    );
    expect(row?.resolution).toBe('returned_unrepaired');
  });
});
