/** AT2 through the screens: a rejected estimate is returned unrepaired; a failed test goes back. */
import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move, record } from '../fixtures/records';
import { noSidewaysScroll, signIn } from './helpers';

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

async function atApproval() {
  const { id } = await makeTicket(businessId, { technicianId: technician.userId });
  const ref = { businessId, ticketId: id };
  await move(admin.actor, id, 'intake', 'inspection');
  await record.inspection(ref);
  await move(admin.actor, id, 'inspection', 'estimate');
  const estimateId = await record.estimate(ref);
  await move(admin.actor, id, 'estimate', 'approval');
  return { id, ref, estimateId };
}

test('a rejected estimate returns the item without repair', async ({ page }) => {
  const { id } = await atApproval();
  await signIn(page, admin);
  await page.goto(`/tickets/${id}`);
  await page.getByLabel(STRINGS.records.rejected, { exact: true }).check();
  await page.getByRole('button', { name: STRINGS.records.saveDecision }).click();
  await expect(page.getByText(STRINGS.records.returnUnrepaired)).toBeVisible();
  // Since M17 every item is ticked before the ticket can close, even when it goes back unrepaired.
  // The box is ticked once the server has saved it, so click and wait rather than check().
  const tick = page.getByRole('checkbox', { name: /^Tick / });
  await tick.click();
  await expect(tick).toBeChecked();
  await expect(page.getByText(STRINGS.records.allTicked)).toBeVisible();
  await page.getByRole('button', { name: STRINGS.records.saveHandover }).click();
  await expect(page.getByText(STRINGS.nextStep.closed)).toBeVisible();
  await expect(page.getByText(STRINGS.resolution.returned_unrepaired, { exact: true })).toBeVisible();
});

test('a failed test goes back to repair', async ({ page }) => {
  const { id, ref, estimateId } = await atApproval();
  await record.approval(ref, estimateId, 'approved');
  await move(admin.actor, id, 'approval', 'repair');
  await record.repair(ref);
  await move(admin.actor, id, 'repair', 'testing');

  await signIn(page, technician);
  await page.goto(`/tickets/${id}`);
  await page.getByLabel(STRINGS.records.failed, { exact: true }).check();
  await page.getByRole('button', { name: STRINGS.records.saveTest }).click();
  await expect(page.getByLabel(STRINGS.records.repairNotes)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Repair done' })).toBeDisabled();
  await noSidewaysScroll(page);
});
