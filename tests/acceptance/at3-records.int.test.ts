import { beforeAll, describe, expect, it } from 'vitest';
import { createEstimate, listRecords, recordApproval, recordInspection } from '@/server/services/records';
import type { DefaultRoleKey } from '@/server/services/tenancy';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';

/** AT3 (service part) for the inspection, estimate and approval permissions of PLAN §6.2. */
let businessId: string;
const users = {} as Record<DefaultRoleKey, TestUser>;

beforeAll(async () => {
  businessId = await makeBusiness();
  for (const role of ['admin', 'manager', 'reception', 'technician'] as const) {
    users[role] = await makeUser(businessId, role);
  }
});

const assigned = () => makeTicket(businessId, { technicianId: users.technician.userId });

const inspect = (user: TestUser, ticketId: string) =>
  recordInspection(user.actor, { ticketId, findings: 'x' });
const estimate = (user: TestUser, ticketId: string) =>
  createEstimate(user.actor, { ticketId, amount: '1', currency: 'AED' });
const approval = async (user: TestUser, ticketId: string) => {
  const { id: estimateId } = await estimate(users.admin, ticketId);
  return recordApproval(user.actor, {
    ticketId,
    estimateId,
    decision: 'approved',
    decidedByName: 'Customer',
    decidedAt: '2026-03-05T10:00',
  });
};

const MATRIX = {
  'inspection.record': { run: inspect, allowed: ['admin', 'manager', 'technician'] },
  'estimate.create': { run: estimate, allowed: ['admin', 'manager', 'technician'] },
  'approval.record': { run: approval, allowed: ['admin', 'manager', 'reception'] },
} as const;

describe.each(Object.entries(MATRIX))('AT3: %s', (_permission, { run, allowed }) => {
  it.each(['admin', 'manager', 'reception', 'technician'] as const)('%s', async (role) => {
    const { id } = await assigned();
    const attempt = run(users[role], id);
    if ((allowed as readonly string[]).includes(role)) await expect(attempt).resolves.toHaveProperty('id');
    else await expect(attempt).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
  });
});

describe('AT3: a technician and a ticket assigned to someone else', () => {
  it('can neither record on it nor read its records', async () => {
    const { id } = await makeTicket(businessId);
    await expect(inspect(users.technician, id)).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
    await expect(estimate(users.technician, id)).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
    await expect(listRecords(users.technician.actor, id)).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
  });
});
