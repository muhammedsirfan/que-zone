import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { getTrackingUrl } from '@/server/services/qr';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { noSidewaysScroll, resetScanLimit, signIn, openMenuLink } from './helpers';

test.beforeEach(resetScanLimit);

test.afterAll(async () => {
  await closeDb();
});

test('what an admin enters is what a customer sees', async ({ page }) => {
  const businessId = await makeBusiness();
  const admin = await makeUser(businessId, 'admin');
  const ticket = await makeTicket(businessId);
  const path = new URL((await getTrackingUrl(admin.actor, ticket.id))!).pathname;

  await signIn(page, admin);
  await openMenuLink(page, STRINGS.nav.admin);
  await page.getByRole('main').getByRole('link', { name: STRINGS.admin.settings }).click();
  await page.getByLabel(STRINGS.settings.displayName).fill('Harbour Phones');
  await page.getByLabel(STRINGS.settings.phone, { exact: true }).fill('04 555 0000');
  await page.getByRole('button', { name: STRINGS.common.save }).click();
  await expect(page.getByRole('status')).toHaveText(STRINGS.presets.saved);
  await noSidewaysScroll(page);

  await page.context().clearCookies();
  await page.goto(path);
  await expect(page.getByText('Harbour Phones')).toBeVisible();
  await expect(page.getByRole('link', { name: '04 555 0000' })).toBeVisible();
});

test('the business colour and name reach the staff app', async ({ page }) => {
  const admin = await makeUser(await makeBusiness(), 'admin');
  await signIn(page, admin);
  await page.goto('/admin/settings');
  await page.getByLabel(STRINGS.settings.displayName).fill('Harbour Phones');

  // A colour too pale for white text is refused, with the reason.
  await page.getByLabel(STRINGS.settings.color, { exact: true }).fill('#ffee88');
  await page.getByRole('button', { name: STRINGS.common.save }).click();
  await expect(page.getByText(STRINGS.settings.colourTooPale)).toBeVisible();

  await page.getByLabel(STRINGS.settings.color, { exact: true }).fill('#7a1f5c');
  await page.getByRole('button', { name: STRINGS.common.save }).click();
  await expect(page.getByRole('status')).toHaveText(STRINGS.presets.saved);
  await expect(
    page.locator('aside, header').getByText('Harbour Phones').filter({ visible: true }),
  ).toBeVisible();
  // The pointer is still over the button, and a hovered button is a lighter shade.
  await page.mouse.move(0, 0);
  await expect(page.getByRole('button', { name: STRINGS.common.save })).toHaveCSS(
    'background-color',
    'rgb(122, 31, 92)',
  );
  await noSidewaysScroll(page);
});
