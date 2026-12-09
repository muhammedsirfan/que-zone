import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { getTagUrl } from '@/server/services/qr';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { resetScanLimit, signIn } from './helpers';

test.beforeEach(resetScanLimit);

/** PLAN §12: no serious or critical accessibility problems. */
let admin: TestUser;
let ticketId: string;
let tagPath: string;

test.beforeAll(async () => {
  const businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  ticketId = (await makeTicket(businessId)).id;
  tagPath = new URL((await getTagUrl(admin.actor, ticketId))!).pathname.replace('/s/', '/t/'); // the customer page (PLAN Q77)
});

test.afterAll(async () => {
  await closeDb();
});

async function expectAccessible(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState('networkidle');
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${url}: ${v.id} at ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(serious).toEqual([]);
}

test('the public pages are accessible', async ({ page }) => {
  await expectAccessible(page, '/login');
  await expectAccessible(page, tagPath);
  await expectAccessible(page, '/t/not-a-tag');
  await expectAccessible(page, '/offline.html');
});

test('the staff pages are accessible', async ({ page }) => {
  await signIn(page, admin);
  for (const url of [
    '/dashboard',
    '/tickets',
    '/tickets/new',
    `/tickets/${ticketId}`,
    `/tickets/${ticketId}/label`,
    '/customers',
    '/admin',
    '/admin/users',
    '/admin/settings',
    '/admin/label-presets',
    '/admin/service-types',
  ]) {
    await expectAccessible(page, url);
  }
});
