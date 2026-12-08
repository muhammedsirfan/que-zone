/** AT1: one ticket passes all seven stages with full history; illegal jumps are refused. */
import { beforeAll, describe, expect, it } from 'vitest';
import { completeTicket, listHistory } from '@/server/services/workflow';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move, record } from '../fixtures/records';

let businessId: string;
let admin: TestUser;
let technician: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  technician = await makeUser(businessId, 'technician');
});

describe('AT1', () => {
  it('walks intake to handover and closes, with the full history', async () => {
    const { id: ticketId } = await makeTicket(businessId, { technicianId: technician.userId });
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
    const done = await move(technician.actor, ticketId, 'testing', 'handover');
    expect(done.ticket).toMatchObject({ stageKey: 'handover', resolution: 'repaired', closedAt: null });

    await expect(completeTicket(admin.actor, { ticketId })).rejects.toMatchObject({
      code: 'QZ_GUARD_FAILED',
    });
    await record.handover(ref);
    const closed = await completeTicket(admin.actor, { ticketId });
    expect(closed.closedAt).toBeInstanceOf(Date);

    const history = await listHistory(admin.actor, ticketId);
    expect(history.map((h) => [h.event, h.stageName])).toEqual([
      ['created', 'Intake'],
      ...['Inspection', 'Estimate', 'Approval', 'Repair', 'Testing', 'Handover'].map((name) => [
        'stage_changed',
        name,
      ]),
      ['closed', null],
    ]);
  }, 60_000);

  it('refuses illegal jumps with the right code', async () => {
    const { id: ticketId } = await makeTicket(businessId, { technicianId: technician.userId });
    const ref = { businessId, ticketId };

    await expect(move(admin.actor, ticketId, 'intake', 'repair')).rejects.toMatchObject({
      code: 'QZ_ILLEGAL_TRANSITION',
    });
    await move(admin.actor, ticketId, 'intake', 'inspection');
    await record.inspection(ref);
    await move(admin.actor, ticketId, 'inspection', 'estimate');
    await expect(move(admin.actor, ticketId, 'estimate', 'approval')).rejects.toMatchObject({
      code: 'QZ_GUARD_FAILED',
      details: { failures: [{ code: 'estimate_exists' }] },
    });
    const estimateId = await record.estimate(ref);
    await move(admin.actor, ticketId, 'estimate', 'approval');
    await record.approval(ref, estimateId, 'rejected');
    await expect(move(admin.actor, ticketId, 'approval', 'repair')).rejects.toMatchObject({
      code: 'QZ_GUARD_FAILED',
      details: { failures: [{ code: 'approval_approved' }] },
    });
  });
});
