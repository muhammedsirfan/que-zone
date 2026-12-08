/** AT7: changing a workflow row in the database changes behaviour without code changes. */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getAvailableTransitions } from '@/server/services/workflow';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move, record } from '../fixtures/records';

let businessId: string;
let admin: TestUser;
let reception: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  reception = await makeUser(businessId, 'reception');
});

// The workflow check script reads every business, so do not leave this one broken.
afterAll(async () => {
  await rawSql(
    sql`update workflow_transitions set guards = '[]', is_active = true where business_id = ${businessId}`,
  );
});

const edge = (from: string, to: string) => sql`
  select t.id from workflow_transitions t
  join workflow_stages f on f.id = t.from_stage_id
  join workflow_stages g on g.id = t.to_stage_id
  where t.business_id = ${businessId} and f.key = ${from} and g.key = ${to}`;

describe('AT7', () => {
  it('follows a deactivated row, an added condition, an added role and a new row', async () => {
    const { id: ticketId } = await makeTicket(businessId);

    // A condition removed from the data stops being enforced.
    await expect(move(reception.actor, ticketId, 'intake', 'inspection')).rejects.toMatchObject({
      code: 'QZ_GUARD_FAILED',
    });
    await rawSql(
      sql`update workflow_transitions set guards = '[]' where id in (${edge('intake', 'inspection')})`,
    );
    await move(reception.actor, ticketId, 'intake', 'inspection');
    await record.inspection({ businessId, ticketId });

    // Reception may not finish an inspection until the role is added to the row.
    await expect(move(reception.actor, ticketId, 'inspection', 'estimate')).rejects.toMatchObject({
      code: 'QZ_ROLE_NOT_ALLOWED',
    });
    await rawSql(sql`update workflow_transitions
      set allowed_role_keys = array_append(allowed_role_keys, 'reception')
      where id in (${edge('inspection', 'estimate')})`);
    await move(reception.actor, ticketId, 'inspection', 'estimate');
    await record.estimate({ businessId, ticketId });

    // A deactivated row disappears.
    await rawSql(
      sql`update workflow_transitions set is_active = false where id in (${edge('estimate', 'approval')})`,
    );
    await expect(move(admin.actor, ticketId, 'estimate', 'approval')).rejects.toMatchObject({
      code: 'QZ_ILLEGAL_TRANSITION',
    });

    // A new row is offered and works.
    await rawSql(sql`
      insert into workflow_transitions
        (business_id, service_type_id, from_stage_id, to_stage_id, kind, label, allowed_role_keys)
      select ${businessId}, f.service_type_id, f.id, g.id, 'forward', 'Skip approval', array['admin']
      from workflow_stages f
      join workflow_stages g on g.service_type_id = f.service_type_id and g.key = 'repair'
      join tickets t on t.service_type_id = f.service_type_id and t.id = ${ticketId}
      where f.key = 'estimate'`);
    expect((await getAvailableTransitions(admin.actor, ticketId)).map((t) => t.label)).toContain(
      'Skip approval',
    );
    await move(admin.actor, ticketId, 'estimate', 'repair');
  });

  it('enforces an added condition, and refuses one the code does not know', async () => {
    const { id: ticketId } = await makeTicket(businessId);
    await rawSql(sql`update workflow_transitions set guards = '[{"key":"technician_assigned"}]'
      where id in (${edge('intake', 'cancelled')})`);
    await expect(move(admin.actor, ticketId, 'intake', 'cancelled', { reason: 'x' })).rejects.toMatchObject({
      code: 'QZ_GUARD_FAILED',
      details: { failures: [{ code: 'technician_assigned' }] },
    });

    await rawSql(sql`update workflow_transitions set guards = '[{"key":"made_up"}]'
      where id in (${edge('intake', 'cancelled')})`);
    await expect(move(admin.actor, ticketId, 'intake', 'cancelled', { reason: 'x' })).rejects.toMatchObject({
      code: 'QZ_GUARD_FAILED',
    });
  });
});
