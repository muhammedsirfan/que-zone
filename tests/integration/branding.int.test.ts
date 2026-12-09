import { describe, expect, it } from 'vitest';
import {
  getBranding,
  getPublicBrandingBySlug,
  getSettings,
  removeLogo,
  updateSettings,
  uploadLogo,
} from '@/server/services/tenancy';
import { makeBusiness, makeUser, rawSql, sql } from '../fixtures';

// The smallest valid PNG (1×1, transparent).
const PNG = Uint8Array.from(
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64',
  ),
);

describe('company logo', () => {
  it('an admin uploads a logo; it shows everywhere and survives a settings save', async () => {
    const businessId = await makeBusiness();
    const admin = await makeUser(businessId, 'admin');
    await uploadLogo(admin.actor, PNG);
    const brand = await getBranding(businessId);
    expect(brand.logoUrl).toMatch(
      new RegExp(`/storage/v1/object/public/brand-assets/${businessId}/logo-.+\.png$`),
    );
    const served = await fetch(brand.logoUrl!);
    expect(served.status).toBe(200);

    const { prefixLocked: _locked, ...form } = await getSettings(admin.actor);
    await updateSettings(admin.actor, form);
    expect((await getBranding(businessId)).logoUrl).toBe(brand.logoUrl);

    await removeLogo(admin.actor);
    expect((await getBranding(businessId)).logoUrl).toBeNull();
    const audits = await rawSql<{ n: number }>(
      sql`select count(*)::int as n from audit_log where business_id = ${businessId} and action = 'business.logo'`,
    );
    expect(audits[0]!.n).toBe(2);
  });

  it('refuses a file that is not really a PNG or JPEG, and a technician', async () => {
    const businessId = await makeBusiness();
    const admin = await makeUser(businessId, 'admin');
    const technician = await makeUser(businessId, 'technician');
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    await expect(uploadLogo(admin.actor, svg)).rejects.toMatchObject({ code: 'QZ_LOGO_INVALID' });
    await expect(uploadLogo(admin.actor, new Uint8Array(1024 * 1024 + 1).fill(0xff))).rejects.toMatchObject({
      code: 'QZ_LOGO_INVALID',
    });
    await expect(uploadLogo(technician.actor, PNG)).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
  });

  it('the branded sign-in finds a company by slug and nothing else', async () => {
    const businessId = await makeBusiness();
    const [row] = await rawSql<{ slug: string; name: string }>(
      sql`select slug, name from businesses where id = ${businessId}`,
    );
    expect(await getPublicBrandingBySlug(row!.slug)).toMatchObject({ name: row!.name });
    expect(await getPublicBrandingBySlug('no-such-company')).toBeNull();
    expect(await getPublicBrandingBySlug("x' or '1'='1")).toBeNull();
  });
});
