/** AT3 through the screens: each role sees and does only its own. */
import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move } from '../fixtures/records';
import { signIn } from './helpers';

let businessId: string;
let admin: TestUser;
let manager: TestUser;
let reception: TestUser;
let technician: TestUser;

test.beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  manager = await makeUser(businessId, 'manager');
  reception = await makeUser(businessId, 'reception');
  technician = await makeUser(businessId, 'technician');
});

test.afterAll(async () => {
  await closeDb();
});

test('a technician sees only assigned tickets', async ({ page }) => {
  const mine = await makeTicket(businessId, { technicianId: technician.userId });
  const other = await makeTicket(businessId);
  await signIn(page, technician);
  await page.goto('/tickets');
  await expect(page.locator(`a[href="/tickets/${mine.id}"]`)).toBeVisible();
  await expect(page.locator(`a[href="/tickets/${other.id}"]`)).toHaveCount(0);

  const response = await page.goto(`/tickets/${other.id}`);
  expect(response?.status()).toBe(404);
  await expect(page.getByText(STRINGS.notFound.title)).toBeVisible();
});

test('reception gets no inspection form, a manager no admin menu', async ({ page }) => {
  const { id } = await makeTicket(businessId, { technicianId: technician.userId });
  await move(admin.actor, id, 'intake', 'inspection');

  await signIn(page, reception);
  await page.goto(`/tickets/${id}`);
  await expect(page.getByRole('heading', { name: STRINGS.nextStep.title })).toBeVisible();
  await expect(page.getByLabel(STRINGS.records.findings)).toHaveCount(0);

  await signIn(page, manager);
  // Managers have an Admin menu since M21/M22 (reports, voice, callbacks, activity log), but not Users.
  await page.goto('/admin');
  await expect(page.getByRole('link', { name: new RegExp(STRINGS.admin.users) })).toHaveCount(0);
  const response = await page.goto('/admin/users');
  expect(response?.status()).toBe(404);

  await page.goto(`/tickets/${id}`);
  await expect(page.getByLabel(STRINGS.records.findings)).toBeVisible();
});
