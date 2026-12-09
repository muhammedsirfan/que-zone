import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { getTagUrl } from '@/server/services/qr';
import { STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { noSidewaysScroll, resetScanLimit, signIn } from './helpers';

test.beforeEach(resetScanLimit);

test.afterAll(async () => {
  await closeDb();
});

test('what an admin enters is what a customer sees', async ({ page }) => {
  const businessId = await makeBusiness();
  const admin = await makeUser(businessId, 'admin');
  const ticket = await makeTicket(businessId);
  const path = new URL((await getTagUrl(admin.actor, ticket.id))!).pathname;

  await signIn(page, admin);
  await page.getByRole('link', { name: STRINGS.nav.admin }).click();
  await page.getByRole('link', { name: STRINGS.admin.settings }).click();
  await page.getByLabel(STRINGS.settings.displayName).fill('Harbour Phones');
  await page.getByLabel(STRINGS.settings.phone).fill('04 555 0000');
  await page.getByRole('button', { name: STRINGS.common.save }).click();
  await expect(page.getByRole('status')).toHaveText(STRINGS.presets.saved);
  await noSidewaysScroll(page);

  await page.context().clearCookies();
  await page.goto(path);
  await expect(page.getByText('Harbour Phones')).toBeVisible();
  await expect(page.getByRole('link', { name: '04 555 0000' })).toBeVisible();
});
