import { describe, expect, it } from 'vitest';
import { can, loadPermissionMap } from '@/server/services/permissions';
import { makeBusiness, makeUser, rawSql, sql } from '../fixtures';

const unassigned = { type: 'ticket', assignedTechnicianId: null } as const;

describe('permissions come from the database', () => {
  it('applies the default grants per role', async () => {
    const businessId = await makeBusiness();
    const admin = await makeUser(businessId, 'admin');
    const manager = await makeUser(businessId, 'manager');
    const reception = await makeUser(businessId, 'reception');
    const technician = await makeUser(businessId, 'technician');

    expect(can(admin.actor, 'user.manage')).toBe(true);
    expect(can(manager.actor, 'user.manage')).toBe(false);
    expect(can(manager.actor, 'ticket.reopen')).toBe(true);
    expect(can(reception.actor, 'approval.record')).toBe(true);
    expect(can(reception.actor, 'estimate.create')).toBe(false);
    expect(can(technician.actor, 'ticket.read', unassigned)).toBe(false);
    expect(
      can(technician.actor, 'ticket.read', { type: 'ticket', assignedTechnicianId: technician.userId }),
    ).toBe(true);
    expect(technician.actor.permissions['customer.read']).toBe('assigned');
  });

  it('changing a role_permissions row changes behaviour for that business only', async () => {
    const [first, second] = [await makeBusiness(), await makeBusiness()];
    const one = await makeUser(first, 'technician');
    const two = await makeUser(second, 'technician');

    await rawSql(sql`
      update role_permissions set scope = 'all'
      where business_id = ${first} and permission_key = 'ticket.read'
        and role_id = (select id from roles where business_id = ${first} and key = 'technician')`);

    const changed = await loadPermissionMap(one.userId, first);
    expect(can({ userId: one.userId, permissions: changed }, 'ticket.read', unassigned)).toBe(true);
    const untouched = await loadPermissionMap(two.userId, second);
    expect(can({ userId: two.userId, permissions: untouched }, 'ticket.read', unassigned)).toBe(false);
  });
});
