import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move } from '../fixtures/records';
import { noSidewaysScroll, signIn } from './helpers';

let admin: TestUser;
let inspected: string;
let waiting: string;

test.beforeAll(async () => {
  const businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  const technician = await makeUser(businessId, 'technician');
  inspected = (await makeTicket(businessId, { technicianId: technician.userId })).id;
  waiting = (await makeTicket(businessId)).id;
  await move(admin.actor, inspected, 'intake', 'inspection');
});

test.afterAll(async () => {
  await closeDb();
});

test('a dashboard card opens the matching list, and search narrows it', async ({ page }) => {
  const link = (id: string) => page.locator(`a[href="/tickets/${id}"]`);
  await signIn(page, admin);

  await page.getByRole('link', { name: /Inspection 1/ }).click();
  await expect(page).toHaveURL(/stage=inspection/);
  await expect(link(inspected)).toBeVisible();
  await expect(link(waiting)).toHaveCount(0);

  await page.getByRole('link', { name: STRINGS.search.clear }).click();
  await expect(link(waiting)).toBeVisible();
  await page.getByLabel(STRINGS.search.label).fill('T-2');
  await page.getByRole('button', { name: STRINGS.common.search }).click();
  await expect(link(waiting)).toBeVisible();
  await expect(link(inspected)).toHaveCount(0);

  await page.getByLabel(STRINGS.search.label).fill('');
  await page.getByText(STRINGS.search.filters).click();
  await page.getByLabel(STRINGS.search.onHold).check();
  await page.getByRole('button', { name: STRINGS.common.search }).click();
  await expect(page.getByText(STRINGS.search.noMatch)).toBeVisible();
  await noSidewaysScroll(page);

  // A hand-typed address with nonsense in it still works.
  const response = await page.goto('/tickets?technician=nobody&from=never');
  expect(response?.status()).toBe(200);
  await expect(link(waiting)).toBeVisible();
});
