import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { getTagUrl } from '@/server/services/qr';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { resetScanLimit, signIn } from './helpers';

test.beforeEach(resetScanLimit);

let admin: TestUser;
let ticketId: string;

test.beforeAll(async () => {
  const businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  ticketId = (await makeTicket(businessId)).id;
});

test.afterAll(async () => {
  await closeDb();
});

test('every page is sent with the security headers', async ({ request }) => {
  const headers = (await request.get('/login')).headers();
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
  expect(headers['permissions-policy']).toBe('camera=(self)');
  expect(headers['strict-transport-security']).toContain('max-age=');
  expect(headers['content-security-policy']).toContain("default-src 'self'");
  expect(headers['content-security-policy']).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  expect(headers['x-powered-by']).toBeUndefined();

  const second = (await request.get('/login')).headers()['content-security-policy'];
  expect(second).not.toBe(headers['content-security-policy']);
});

/** A blocked script or style shows only as a browser warning, so the pages are checked for them. */
async function collectViolations(page: Page): Promise<string[]> {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (/content security policy/i.test(message.text())) violations.push(message.text());
  });
  return violations;
}

test('the pages work under the content security policy', async ({ page }) => {
  const violations = await collectViolations(page);
  const path = new URL((await getTagUrl(admin.actor, ticketId))!).pathname.replace('/s/', '/t/'); // the customer page (PLAN Q77)
  await page.goto(path);
  await page.goto('/no-such-page');
  await signIn(page, admin);
  for (const url of [
    '/dashboard',
    '/tickets',
    '/tickets/new',
    `/tickets/${ticketId}`,
    `/tickets/${ticketId}/label`,
    '/customers',
    '/admin',
    '/admin/settings',
    '/admin/label-presets',
  ]) {
    await page.goto(url);
    await page.waitForLoadState('networkidle');
  }
  expect(violations).toEqual([]);
});

test('too many tries for one email are refused', async ({ page }) => {
  await page.goto('/login');
  const email = `${randomUUID()}@example.test`;
  const refused = page.getByText(STRINGS.errors.QZ_RATE_LIMIT);
  // The test server allows 8 a minute for one email.
  for (let i = 0; i < 9; i++) {
    await page.getByLabel(STRINGS.auth.email).fill(email);
    await page.getByLabel(STRINGS.auth.password).fill('wrong-password');
    const answered = page.waitForResponse((response) => response.request().method() === 'POST');
    await page.getByRole('button', { name: STRINGS.auth.submit }).click();
    await answered;
    await expect(page.getByRole('button', { name: STRINGS.auth.submit })).toBeEnabled();
  }
  await expect(refused).toBeVisible();
});

test('the health check answers', async ({ request }) => {
  const response = await request.get('/api/health');
  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
});
