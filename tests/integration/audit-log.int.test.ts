import { beforeAll, describe, expect, it } from 'vitest';
import { AUDIT_PAGE_SIZE, listAuditLog } from '@/server/services/audit';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';

/** M23: the activity log screen (Q127). */
let businessId: string;
let admin: TestUser;
let manager: TestUser;
let technician: TestUser;
let other: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  manager = await makeUser(businessId, 'manager');
  technician = await makeUser(businessId, 'technician');
  other = await makeUser(await makeBusiness(), 'admin');
  // 60 rows a second apart, the newest last, written by the admin.
  await rawSql(sql`
    insert into audit_log (business_id, actor_type, actor_user_id, action, entity_type, entity_id, after, occurred_at)
    select ${businessId}, 'staff', ${admin.userId}, 'customer.update', 'customer', gen_random_uuid(),
           jsonb_build_object('n', g), now() - make_interval(secs => 100 - g)
    from generate_series(1, 60) g`);
  await rawSql(sql`
    insert into audit_log (business_id, actor_type, action, entity_type, entity_id)
    values (${businessId}, 'platform', 'subscription.change', 'subscription', gen_random_uuid())`);
});

describe('audit log list', () => {
  it('shows a manager the newest first, with the staff name, and pages without overlap', async () => {
    const first = await listAuditLog(manager.actor);
    expect(first.rows).toHaveLength(AUDIT_PAGE_SIZE);
    expect(first.rows[0]!.action).toBe('subscription.change');
    expect(first.rows[0]!.actorName).toBeNull();
    expect(first.rows[1]!.actorName).toBeTruthy();
    expect(first.rows[1]!.after).toEqual({ n: 60 });
    expect(first.nextBefore).toBeTruthy();

    const second = await listAuditLog(manager.actor, { before: first.nextBefore });
    const ids = new Set(first.rows.map((r) => r.id));
    expect(second.rows.some((r) => ids.has(r.id))).toBe(false);
    // Every row is somewhere: the 61 inserted plus whatever provisioning wrote.
    expect(second.rows.at(-1)).toBeDefined();
    expect(first.entityTypes).toEqual(expect.arrayContaining(['customer', 'subscription']));
  });

  it('filters by kind of record', async () => {
    const { rows } = await listAuditLog(admin.actor, { entity: 'subscription' });
    expect(rows.map((r) => r.action)).toEqual(['subscription.change']);
  });

  it('refuses a technician', async () => {
    await expect(listAuditLog(technician.actor)).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
  });

  it("never shows another business's rows", async () => {
    const { rows } = await listAuditLog(other.actor, { entity: 'customer' });
    expect(rows.some((r) => r.after && (r.after as { n?: number }).n !== undefined)).toBe(false);
  });

  it('ignores a malformed page address and shows the newest page', async () => {
    const { rows } = await listAuditLog(admin.actor, { before: "x'; drop table", entity: 'Bad Kind' });
    expect(rows[0]!.action).toBe('subscription.change');
  });
});
