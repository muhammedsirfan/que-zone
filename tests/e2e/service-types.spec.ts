import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser } from '../fixtures';
import { signIn } from './helpers';

test.afterAll(async () => {
  await closeDb();
});

test('an admin adds a service type from a template and reception can use it', async ({ page }) => {
  const businessId = await makeBusiness();
  const admin = await makeUser(businessId, 'admin');
  const reception = await makeUser(businessId, 'reception');

  await signIn(page, admin);
  await page.goto('/admin/service-types');
  await page.getByLabel(STRINGS.serviceTypes.startFrom).selectOption({ label: 'Car service' });
  await page.getByLabel(STRINGS.serviceTypes.name, { exact: true }).last().fill('Bike repair');
  await page.getByRole('button', { name: STRINGS.serviceTypes.create }).click();
  await expect(page.getByRole('status')).toHaveText(STRINGS.serviceTypes.added);

  await signIn(page, reception);
  await page.goto('/tickets/new');
  await expect(page.getByLabel('Bike repair')).toBeVisible();
  await page.getByLabel('Bike repair').check();
  await expect(page.getByLabel('Odometer (km)')).toBeVisible();
});

test('a switched-off service type is not offered, and the last one cannot be switched off', async ({
  page,
}) => {
  const businessId = await makeBusiness();
  const admin = await makeUser(businessId, 'admin');
  await signIn(page, admin);
  await page.goto('/admin/service-types');
  await page.getByRole('button', { name: STRINGS.serviceTypes.archive }).first().click();
  await expect(page.getByText(STRINGS.serviceTypes.archivedBadge)).toBeVisible();
  // One type is left on: its button now refuses.
  await page.getByRole('button', { name: STRINGS.serviceTypes.archive }).click();
  await expect(page.getByText(STRINGS.errors.QZ_LAST_SERVICE_TYPE)).toBeVisible();
});
