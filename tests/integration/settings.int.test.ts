import { beforeAll, describe, expect, it } from 'vitest';
import { getBranding, getBusiness, getSettings, updateSettings } from '@/server/services/tenancy';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';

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
    expect(business.featureFlags).toEqual({ customerStatusPage: true, photoUpload: false });

    const audit = await rawSql(sql`select before, after from audit_log
      where business_id = ${businessId} and action = 'business.settings'`);
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toContain('123 4567');
    expect(JSON.stringify(audit)).not.toContain('desk@corner.example');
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
