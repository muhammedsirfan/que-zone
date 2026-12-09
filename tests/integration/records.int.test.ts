import { beforeAll, describe, expect, it } from 'vitest';
import {
  correctRecord,
  createEstimate,
  listRecords,
  recordApproval,
  recordInspection,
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

const decidedAt = '2026-03-05T10:00';
const newTicket = () => makeTicket(businessId, { technicianId: technician.userId });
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
  const { id } = await newTicket();
  await move(admin.actor, id, 'intake', 'inspection');
  await recordInspection(technician.actor, { ticketId: id, findings: 'Board fault' });
  await move(technician.actor, id, 'inspection', 'estimate');
  const estimate = await createEstimate(technician.actor, { ticketId: id, amount: '250', currency: 'AED' });
  await move(technician.actor, id, 'estimate', 'approval');
  return { ticketId: id, estimateId: estimate.id };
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
    const { id } = await newTicket();
    await move(admin.actor, id, 'intake', 'inspection');
    await recordInspection(technician.actor, { ticketId: id, findings: 'Cracked hinge' });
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
    expect(next.find((t) => t.toStageKey === 'estimate')?.enabled).toBe(true);
  });

  it('keeps the original when corrected, and only the current one can be corrected', async () => {
    const { id } = await newTicket();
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
    const { id } = await newTicket();
    const first = await recordInspection(technician.actor, { ticketId: id, findings: 'A' });
    await correctRecord(technician.actor, 'inspections', first.id, { findings: 'B' });
    await createEstimate(technician.actor, { ticketId: id, amount: '5', currency: 'AED' });
    const types = (await getTimeline(admin.actor, id)).map((e) => e.type);
    expect(types).toEqual(['created', 'inspectionRecorded', 'inspectionCorrected', 'estimateRecorded']);
  });

  it('refuses records and corrections on a closed ticket', async () => {
    const { id } = await newTicket();
    const first = await recordInspection(technician.actor, { ticketId: id, findings: 'A' });
    await move(admin.actor, id, 'intake', 'cancelled', { reason: 'No longer wanted' });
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
    await expect(recordApproval(reception.actor, input)).rejects.toMatchObject({ code: 'QZ_STALE' });
    expect(await count('approvals', ticketId)).toBe(1);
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
    expect(moves.map((t) => [t.toStageKey, t.approvalDecision])).toEqual([
      ['repair', 'approved'],
      ['handover', 'rejected'],
      ['cancelled', null],
    ]);
  });
});
