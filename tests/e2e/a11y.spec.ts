import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { getTrackingUrl } from '@/server/services/qr';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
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
  tagPath = new URL((await getTrackingUrl(admin.actor, ticketId))!).pathname;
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
    '/admin/audit',
    '/welcome',
    '/reports',
    '/callbacks',
  ]) {
    await expectAccessible(page, url);
  }
});

test('the command bar is accessible and finds a page', async ({ page }) => {
  await signIn(page, admin);
  await page.waitForLoadState('networkidle');
  await page.keyboard.press('Control+k');
  const box = page.getByRole('combobox');
  await expect(box).toBeFocused();
  const { violations } = await new AxeBuilder({ page })
    .include('[role="dialog"], [role="alertdialog"]')
    .analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  await box.fill(STRINGS.audit.title.slice(0, 6));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/admin\/audit$/);
});

test('the confirm dialog is accessible', async ({ page }) => {
  await signIn(page, admin);
  await page.goto(`/tickets/${ticketId}`);
  await page.waitForLoadState('networkidle');
  await page.getByText(STRINGS.trackingPanel.revoke, { exact: true }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).include('[role="alertdialog"]').analyze();
  expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  await dialog.getByRole('button', { name: STRINGS.confirm.cancel }).click();
  await expect(dialog).toHaveCount(0);
});
