import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { signIn } from './helpers';

let businessId: string;
let admin: TestUser;
let technician: TestUser;

test.beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  technician = await makeUser(businessId, 'technician');
});

test.afterAll(async () => {
  await closeDb();
});

test('assign, start inspection, hold, release and cancel from the ticket page', async ({ page }) => {
  const { id } = await makeTicket(businessId);
  await signIn(page, admin);
  await page.goto(`/tickets/${id}`);

  // The blocked step says what is missing, and the same box lets you fix it.
  const start = page.getByRole('button', { name: 'Start inspection' });
  await expect(start).toBeDisabled();
  await expect(page.getByText(STRINGS.guards.technician_assigned)).toBeVisible();
  await page.getByLabel(STRINGS.nextStep.technician).selectOption(technician.userId);
  await expect(start).toBeEnabled();
  await start.click();

  await expect(page.getByRole('button', { name: 'Inspection done' })).toBeDisabled();
  await expect(page.getByRole('listitem').filter({ hasText: 'Inspection' }).first()).toBeVisible();

  await page.getByRole('button', { name: STRINGS.nextStep.hold, exact: true }).click();
  await page.getByLabel(STRINGS.nextStep.holdQuestion).selectOption('waiting_parts');
  await page.getByRole('button', { name: STRINGS.nextStep.confirm }).click();
  await expect(page.getByText('On hold: Waiting for parts', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: STRINGS.nextStep.release }).click();
  await expect(page.getByRole('button', { name: STRINGS.nextStep.release })).toBeHidden();

  await page.getByRole('button', { name: 'Cancel ticket' }).click();
  await page.getByLabel(STRINGS.nextStep.reason).fill('Customer changed their mind');
  await page.getByRole('button', { name: STRINGS.nextStep.confirm }).click();
  await expect(page.getByText(STRINGS.progress.cancelled)).toBeVisible();
  await expect(page.getByText('Customer changed their mind')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reopen' })).toBeEnabled();

  // Nothing spills sideways on a phone.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});

test('arrowing through the technician list saves only where the person stops', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'a keyboard behaviour');
  const own = await makeBusiness();
  const owner = await makeUser(own, 'admin');
  await makeUser(own, 'technician');
  await makeUser(own, 'technician');
  const { id } = await makeTicket(own);
  await signIn(page, owner);
  await page.goto(`/tickets/${id}`);

  const select = page.getByLabel(STRINGS.nextStep.technician);
  await select.focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  const chosen = await select.locator('option').nth(2).getAttribute('value');
  await expect(page.getByRole('button', { name: 'Start inspection' })).toBeEnabled();
  await expect(select).toHaveValue(chosen!);
  await expect(select).toBeFocused();
  await expect(page.getByText(/^Assigned to /)).toHaveCount(1);
});
