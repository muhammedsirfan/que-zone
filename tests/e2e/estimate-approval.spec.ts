import { expect, test, type Page } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move } from '../fixtures/records';

let businessId: string;
let admin: TestUser;
let reception: TestUser;
let technician: TestUser;

test.beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  reception = await makeUser(businessId, 'reception');
  technician = await makeUser(businessId, 'technician');
});

test.afterAll(async () => {
  await closeDb();
});

async function signIn(page: Page, user: TestUser) {
  await page.context().clearCookies();
  await page.goto('/login');
  await page.getByLabel(STRINGS.auth.email).fill(user.email);
  await page.getByLabel(STRINGS.auth.password).fill(user.password);
  await page.getByRole('button', { name: STRINGS.auth.submit }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('technician inspects and estimates, reception records the approval', async ({ page }) => {
  const { id } = await makeTicket(businessId, { technicianId: technician.userId });
  await move(admin.actor, id, 'intake', 'inspection');

  await signIn(page, technician);
  await page.goto(`/tickets/${id}`);
  await page.getByLabel(STRINGS.records.findings).fill('Charging port is broken');
  await page.getByRole('button', { name: STRINGS.records.saveFindings }).click();
  await page.getByRole('button', { name: 'Inspection done' }).click();

  await page.getByRole('button', { name: STRINGS.records.saveEstimate }).click();
  await expect(page.getByText(STRINGS.validation.required)).toBeVisible();
  await page.getByLabel(STRINGS.records.amount).fill('150');
  await page.getByRole('button', { name: STRINGS.records.saveEstimate }).click();

  // The price can be changed before it is sent; the first one is kept.
  await page.getByRole('button', { name: `Change: ${STRINGS.records.estimate}` }).click();
  await page.getByLabel(STRINGS.records.amount).fill('175.50');
  await page.getByRole('button', { name: STRINGS.records.saveEstimate }).click();
  await expect(page.getByText(STRINGS.records.earlier)).toBeVisible();
  await page.getByRole('button', { name: 'Send for approval' }).click();
  await expect(page.getByRole('button', { name: STRINGS.records.saveDecision })).toBeHidden();

  await signIn(page, reception);
  await page.goto(`/tickets/${id}`);
  await expect(page.getByText(/175\.50/).first()).toBeVisible();
  await page.getByLabel(STRINGS.records.approved).check();
  await expect(page.getByLabel(STRINGS.records.decidedBy)).toHaveValue('Test Customer');
  await page.getByRole('button', { name: STRINGS.records.saveDecision }).click();

  await expect(page.getByText('Estimate approved by Test Customer')).toBeVisible();
  await expect(page.getByText('Moved to Repair')).toBeVisible();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
