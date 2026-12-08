/** AT2: a rejected estimate ends correctly; a failed test returns to Repair. */
import { beforeAll, describe, expect, it } from 'vitest';
import { completeTicket, getAvailableTransitions } from '@/server/services/workflow';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move, record } from '../fixtures/records';

let businessId: string;
let admin: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
});

async function toApproval() {
  const technician = await makeUser(businessId, 'technician');
  const { id: ticketId } = await makeTicket(businessId, { technicianId: technician.userId });
  const ref = { businessId, ticketId };
  await move(admin.actor, ticketId, 'intake', 'inspection');
  await record.inspection(ref);
  await move(admin.actor, ticketId, 'inspection', 'estimate');
  const estimateId = await record.estimate(ref);
  await move(admin.actor, ticketId, 'estimate', 'approval');
  return { ref, ticketId, estimateId };
}

describe('AT2', () => {
  it('returns a rejected item unrepaired and closes it at handover', async () => {
    const { ref, ticketId, estimateId } = await toApproval();
    await record.approval(ref, estimateId, 'rejected');
    const returned = await move(admin.actor, ticketId, 'approval', 'handover');
    expect(returned.ticket.resolution).toBe('returned_unrepaired');
    await record.handover(ref);
    const closed = await completeTicket(admin.actor, { ticketId });
    expect(closed).toMatchObject({ resolution: 'returned_unrepaired' });
    expect(closed.closedAt).toBeInstanceOf(Date);
  });

  it('sends a failed test back to repair, and needs new repair work and a new test', async () => {
    const { ref, ticketId, estimateId } = await toApproval();
    await record.approval(ref, estimateId, 'approved');
    await move(admin.actor, ticketId, 'approval', 'repair');
    await record.repair(ref);
    await move(admin.actor, ticketId, 'repair', 'testing');
    await record.test(ref, 'failed');
    await expect(move(admin.actor, ticketId, 'testing', 'handover')).rejects.toMatchObject({
      code: 'QZ_GUARD_FAILED',
    });
    await move(admin.actor, ticketId, 'testing', 'repair');

    // The earlier repair entry and failed test no longer count.
    await expect(move(admin.actor, ticketId, 'repair', 'testing')).rejects.toMatchObject({
      code: 'QZ_GUARD_FAILED',
    });
    await record.repair(ref);
    await move(admin.actor, ticketId, 'repair', 'testing');
    const blocked = await getAvailableTransitions(admin.actor, ticketId);
    expect(blocked.filter((t) => t.enabled && t.kind !== 'cancel')).toEqual([]);

    await record.test(ref, 'passed');
    const passed = await move(admin.actor, ticketId, 'testing', 'handover');
    expect(passed.ticket.resolution).toBe('repaired');
  });
});
