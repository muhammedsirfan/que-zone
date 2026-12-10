import { beforeAll, describe, expect, it } from 'vitest';
import { listAuditLog } from '@/server/services/audit';
import { dismissOnboarding, getOnboarding } from '@/server/services/tenancy';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';

/** M23: the welcome checklist ticks itself from the data (Q126). */
let businessId: string;
let admin: TestUser;
let reception: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
});

describe('welcome checklist', () => {
  it('starts with nothing done and the card shown', async () => {
    const o = await getOnboarding(admin.actor);
    expect(o.done).toEqual({
      details: false,
      logo: false,
      colour: false,
      label: false,
      staff: false,
      ticket: false,
    });
    expect(o.showCard).toBe(true);
  });

  it('ticks steps from the data', async () => {
    reception = await makeUser(businessId, 'reception');
    await makeTicket(businessId);
    await rawSql(sql`update businesses set branding = branding
      || '{"colors":{"primary":"#0f766e"},"contact":{"phone":"+97140000000"}}'::jsonb
      where id = ${businessId}`);
    const o = await getOnboarding(admin.actor);
    expect(o.done).toMatchObject({ details: true, colour: true, staff: true, ticket: true, logo: false });
    expect(o.doneCount).toBe(4);
  });

  it('is only for people who manage settings', async () => {
    await expect(getOnboarding(reception.actor)).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
    await expect(dismissOnboarding(reception.actor)).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
  });

  it('skipping hides the card, keeps the other settings and is audited', async () => {
    await rawSql(sql`update businesses set settings = settings || '{"tax":{"rateBp":700}}'::jsonb
      where id = ${businessId}`);
    await dismissOnboarding(admin.actor);
    const o = await getOnboarding(admin.actor);
    expect(o.dismissed).toBe(true);
    expect(o.showCard).toBe(false);
    const [row] = await rawSql<{ tax: unknown }>(
      sql`select settings -> 'tax' as tax from businesses where id = ${businessId}`,
    );
    expect(row!.tax).toEqual({ rateBp: 700 });
    const { rows } = await listAuditLog(admin.actor, { entity: 'business' });
    expect(rows.map((r) => r.action)).toContain('business.onboarding_skipped');
  });
});
