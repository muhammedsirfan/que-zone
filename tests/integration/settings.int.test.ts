import { beforeAll, describe, expect, it } from 'vitest';
import { getBranding, getBusiness, getSettings, updateSettings } from '@/server/services/tenancy';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';

let businessId: string;
let admin: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
});

describe('business settings', () => {
  it('saves branding and what the customer sees', async () => {
    const before = await getSettings(admin.actor);
    await updateSettings(admin.actor, {
      ...before,
      displayName: 'Corner Repairs',
      color: '#aa3300',
      phone: '04 123 4567',
      email: 'desk@corner.example',
      website: 'https://corner.example',
      showExpectedDate: false,
      photoUpload: false,
      maxPerTicket: '8',
      taxPercent: '7.5',
    });

    expect(await getBranding(businessId)).toMatchObject({
      name: 'Corner Repairs',
      color: '#aa3300',
      phone: '04 123 4567',
      website: 'https://corner.example',
      logoUrl: null,
    });
    const business = await getBusiness(admin.actor);
    expect(business.settings.statusPage).toEqual({ showExpectedDate: false, showItemSummary: true });
    expect(business.settings.photo).toMatchObject({ maxPerTicket: 8, maxLongEdgePx: 1600 });
    expect(business.settings.tax.rateBp).toBe(750);
    expect(business.featureFlags).toEqual({ customerStatusPage: true, photoUpload: false });

    const audit = await rawSql(sql`select before, after from audit_log
      where business_id = ${businessId} and action = 'business.settings'`);
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toContain('123 4567');
    expect(JSON.stringify(audit)).not.toContain('desk@corner.example');
  });

  it('saves the words the business uses', async () => {
    const current = await getSettings(admin.actor);
    await updateSettings(admin.actor, {
      ...current,
      vocabulary: { ...current.vocabulary, technician: { one: ' mechanic ', many: 'mechanics' } },
    });
    const business = await getBusiness(admin.actor);
    expect(business.settings.vocabulary.technician).toEqual({ one: 'mechanic', many: 'mechanics' });
    expect(business.settings.vocabulary.item.one).toBe('item');
    expect(business.settings.statusPage.showItemSummary).toBe(true);
  });

  it('refuses a word that looks like a token', async () => {
    const current = await getSettings(admin.actor);
    await expect(
      updateSettings(admin.actor, {
        ...current,
        vocabulary: { ...current.vocabulary, item: { one: '{item}', many: 'items' } },
      }),
    ).rejects.toThrow();
  });

  it('clears a field that is emptied', async () => {
    const current = await getSettings(admin.actor);
    await updateSettings(admin.actor, { ...current, phone: '' });
    expect((await getBranding(businessId)).phone).toBeNull();
  });

  it('accepts only web addresses', async () => {
    const current = await getSettings(admin.actor);
    for (const bad of [{ website: 'javascript:alert(1)' }, { logoUrl: 'http://corner.example/l.png' }]) {
      await expect(updateSettings(admin.actor, { ...current, ...bad })).rejects.toMatchObject({
        name: 'ZodError',
      });
    }
  });

  it('is not for the technician', async () => {
    const technician = await makeUser(businessId, 'technician');
    await expect(getSettings(technician.actor)).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
  });
});

describe('business details', () => {
  async function fresh() {
    const id = await makeBusiness();
    const owner = await makeUser(id, 'admin');
    return { id, owner, current: await getSettings(owner.actor) };
  }

  it('saves the name, time zone, currency, country and ticket prefix', async () => {
    const { id, owner, current } = await fresh();
    expect(current).toMatchObject({ ticketPrefix: 'QZ', prefixLocked: false });
    await updateSettings(owner.actor, {
      ...current,
      name: 'Harbour Phones LLC',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      defaultCountry: 'IN',
      ticketPrefix: 'HP',
    });
    expect(await getBusiness(owner.actor)).toMatchObject({
      name: 'Harbour Phones LLC',
      timezone: 'Asia/Kolkata',
      currency: 'INR',
      defaultCountry: 'IN',
      ticketPrefix: 'HP',
    });
    expect((await getBranding(id)).name).toBe('Harbour Phones LLC');
    const events = await rawSql(
      sql`select 1 from events where business_id = ${id} and type = 'business.updated'`,
    );
    expect(events).toHaveLength(1);
  });

  it('locks the ticket prefix once there is a ticket', async () => {
    const { id, owner, current } = await fresh();
    await makeTicket(id);
    expect((await getSettings(owner.actor)).prefixLocked).toBe(true);
    await expect(updateSettings(owner.actor, { ...current, ticketPrefix: 'HP' })).rejects.toMatchObject({
      code: 'QZ_PREFIX_LOCKED',
    });
    await updateSettings(owner.actor, { ...current, name: 'Still Fine' });
  });

  it('refuses nonsense', async () => {
    const { owner, current } = await fresh();
    const bad = [
      { timezone: 'Mars/Olympus' },
      { currency: 'ZZZ' },
      { defaultCountry: 'ZZ' },
      { ticketPrefix: 'a-1' },
      { name: ' ' },
      { color: '#ffee00' },
    ];
    for (const change of bad) {
      await expect(
        updateSettings(owner.actor, { ...current, ...change }),
        JSON.stringify(change),
      ).rejects.toMatchObject({ name: 'ZodError' });
    }
  });
});
