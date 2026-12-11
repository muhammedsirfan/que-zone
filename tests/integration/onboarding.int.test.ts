import { beforeAll, describe, expect, it } from 'vitest';
import { listAuditLog } from '@/server/services/audit';
import {
  dismissOnboarding,
  getOnboarding,
  getSettings,
  updateBusinessDetails,
} from '@/server/services/tenancy';
import { toActionResult } from '@/server/lib/action-result';
import { STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';

/** M23: the welcome checklist ticks itself from the data (Q126). Four steps in order since Q158. */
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
    expect(o.done).toEqual({ details: false, staff: false, label: false, ticket: false });
    expect(o.total).toBe(4);
    expect(o.showCard).toBe(true);
  });

  it('ticks steps from the data', async () => {
    reception = await makeUser(businessId, 'reception');
    await makeTicket(businessId);
    await rawSql(sql`update businesses set branding = branding
      || '{"contact":{"phone":"+97140000000"}}'::jsonb
      where id = ${businessId}`);
    const o = await getOnboarding(admin.actor);
    expect(o.done).toEqual({ details: true, staff: true, label: false, ticket: true });
    expect(o.doneCount).toBe(3);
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

describe('setup step 1: business details (Q158)', () => {
  it('saves the name and contact details and leaves every other setting as it was', async () => {
    const id = await makeBusiness();
    const owner = await makeUser(id, 'admin');
    // A stored value the full settings form would now refuse must not block this step.
    await rawSql(sql`update businesses set branding = branding
      || '{"colors":{"primary":"#f0f0f0"},"contact":{"website":"https://shop.example"}}'::jsonb
      where id = ${id}`);
    await updateBusinessDetails(owner.actor, {
      name: 'Fixit Shop',
      displayName: '',
      phone: '+971 4 123 4567',
      email: 'desk@fixit.example',
      address: '1 Main Street',
    });
    const settings = await getSettings(owner.actor);
    expect(settings).toMatchObject({
      name: 'Fixit Shop',
      phone: '+971 4 123 4567',
      email: 'desk@fixit.example',
      address: '1 Main Street',
      website: 'https://shop.example',
    });
    const [stored] = await rawSql<{ colour: string }>(
      sql`select branding -> 'colors' ->> 'primary' as colour from businesses where id = ${id}`,
    );
    expect(stored!.colour).toBe('#f0f0f0');
    expect((await getOnboarding(owner.actor)).done.details).toBe(true);
    const { rows } = await listAuditLog(owner.actor, { entity: 'business' });
    expect(rows.map((r) => r.action)).toContain('business.settings');
  });

  it('says which field is wrong and why', async () => {
    const id = await makeBusiness();
    const owner = await makeUser(id, 'admin');
    const result = await toActionResult(() =>
      updateBusinessDetails(owner.actor, { name: 'X', email: 'not an email' }),
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error.issues).toEqual(
      expect.arrayContaining([
        { path: 'name', message: STRINGS.validation.nameTooShort },
        { path: 'email', message: STRINGS.validation.email },
      ]),
    );
  });

  it('is only for people who manage settings', async () => {
    const id = await makeBusiness();
    const desk = await makeUser(id, 'reception');
    await expect(updateBusinessDetails(desk.actor, { name: 'Fixit' })).rejects.toMatchObject({
      code: 'QZ_FORBIDDEN',
    });
  });
});
