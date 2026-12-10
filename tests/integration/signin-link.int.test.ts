import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { listPlans } from '@/server/services/billing';
import { renderWelcome } from '@/server/services/notifications';
import {
  createBusinessWithAdmin,
  firstAdmin,
  listBusinessTypes,
  makePlatformContext,
  newSignInLink,
} from '@/server/services/tenancy';
import { rawSql, sql } from '../fixtures';

/** M33: a new company's admin gets a "set your password" link by email and on screen; no temporary password. */
const platform = makePlatformContext(randomUUID());

async function newCompany() {
  const type = (await listBusinessTypes(platform)).find((t) => t.isActive)!;
  const plan = (await listPlans()).find((p) => p.isActive && p.bands.some((b) => b.isActive))!;
  const tag = randomUUID().slice(0, 8);
  return createBusinessWithAdmin(platform, {
    name: `Test t-${tag}`,
    businessTypeId: type.id,
    planId: plan.id,
    bandId: plan.bands.find((b) => b.isActive)!.id,
    trialDays: 14,
    adminName: 'First Admin',
    adminEmail: `admin-${tag}@example.test`,
  });
}

describe('sign-in link for the first admin', () => {
  it('a new company comes with a one-use set-password link and no password', async () => {
    const created = await newCompany();
    expect(created).not.toHaveProperty('temporaryPassword');
    const url = new URL(created.signInLink);
    expect(url.pathname).toBe('/auth/confirm');
    expect(url.searchParams.get('type')).toBe('recovery');
    expect(url.searchParams.get('token_hash')).toBeTruthy();
    // Tests run with no mail server: the email is logged, not sent.
    expect(created.emailed).toBe('logged');
    expect(await firstAdmin(created.businessId)).toMatchObject({ pending: true, name: 'First Admin' });
  });

  it('the owner can make a new link while the admin has not chosen a password', async () => {
    const created = await newCompany();
    const again = await newSignInLink(platform, created.businessId, { email: true });
    expect(again.link).not.toBe(created.signInLink);
    expect(again.emailed).toBe('logged');
    const copyOnly = await newSignInLink(platform, created.businessId, { email: false });
    expect(copyOnly.emailed).toBeNull();
    const audit = await rawSql<{ action: string; after: unknown }>(
      sql`select action, after from platform_audit_log where entity_id = ${created.businessId}
          and action = 'business.signin_link' order by created_at`,
    );
    expect(audit).toHaveLength(2);
    // The link is a credential: it never reaches the audit log.
    expect(JSON.stringify(audit)).not.toContain('token_hash');
  });

  it('no new link once the admin has set a password', async () => {
    const created = await newCompany();
    await rawSql(
      sql`update memberships set must_change_password = false where business_id = ${created.businessId}`,
    );
    await expect(newSignInLink(platform, created.businessId, { email: false })).rejects.toMatchObject({
      code: 'QZ_ALREADY_SET',
    });
  });

  it('the welcome email names the company, the sign-in email and the link', () => {
    const email = renderWelcome({
      adminName: 'Sara <b>',
      businessName: 'Fix & Co',
      email: 'sara@example.test',
      link: 'http://localhost:3000/auth/confirm?token_hash=abc&type=recovery',
    });
    expect(email.subject).toBe('Set your password for Fix & Co');
    expect(email.text).toContain('http://localhost:3000/auth/confirm?token_hash=abc&type=recovery');
    expect(email.text).toContain('sara@example.test');
    expect(email.html).toContain('Sara &lt;b&gt;');
    expect(email.html).toContain('token_hash=abc&amp;type=recovery');
  });
});
