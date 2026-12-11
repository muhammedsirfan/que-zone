/**
 * The demo's golden path (commercial spec §11): intake with two items → label PDF → customer approves on the
 * tracking page → handover by scanning both stickers → closed. Steps that need no screen use fixtures.
 */
import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { getTagUrl, getTrackingUrl } from '@/server/services/qr';
import { assignTechnician } from '@/server/services/tickets';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { move, record } from '../fixtures/records';
import { resetScanLimit, signIn } from './helpers';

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

test.beforeEach(resetScanLimit);

test.afterAll(async () => {
  await closeDb();
});

test('two items in, labels printed, the customer approves, both stickers scanned out', async ({ page }) => {
  // Intake with two items.
  await signIn(page, reception);
  await page.goto('/tickets/new');
  await page.getByLabel(STRINGS.intake.phoneLookup).fill('050 222 3344');
  await page.getByRole('button', { name: STRINGS.intake.find }).click();
  await page.getByLabel(STRINGS.customers.fullName).fill('Layla Nasser');
  await page.getByLabel(STRINGS.customers.email).fill('layla.nasser@example.com');
  await page.getByLabel('Laptop & electronics repair').check();
  await page.getByLabel(STRINGS.tickets.itemType).first().fill('Laptop');
  await page.getByLabel(STRINGS.tickets.problem).first().fill('Screen flickers');
  await page.getByRole('button', { name: STRINGS.intake.addItem }).click();
  await page.getByLabel(STRINGS.tickets.itemType).nth(1).fill('Charger');
  await page.getByRole('button', { name: STRINGS.intake.submit, exact: true }).click();
  await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]{36}\?new=1$/);
  const id = new URL(page.url()).pathname.split('/').pop()!;

  // One label per item, as an exact-size PDF.
  const pdf = await page.request.get(`/tickets/${id}/label/pdf`);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()['content-type']).toContain('application/pdf');

  // Inspection and estimate by fixture, then the customer decides on the tracking page.
  const ref = { businessId, ticketId: id };
  const [row] = await rawSql<{ version: number }>(sql`select version from tickets where id = ${id}`);
  await assignTechnician(admin.actor, {
    ticketId: id,
    technicianId: technician.userId,
    expectedVersion: row!.version,
  });
  await move(admin.actor, id, 'intake', 'inspection');
  await record.inspection(ref);
  await move(admin.actor, id, 'inspection', 'estimate');
  await record.estimate(ref);
  await move(admin.actor, id, 'estimate', 'approval');

  const tracking = new URL((await getTrackingUrl(admin.actor, id))!).pathname;
  await page.context().clearCookies();
  await page.goto(tracking);
  await page.getByLabel(STRINGS.publicStatus.yourName).fill('Layla Nasser');
  await page.getByRole('button', { name: STRINGS.publicStatus.approve, exact: true }).click();
  await expect(page.getByText(STRINGS.publicStatus.confirmApproveTitle)).toBeVisible();
  await page.getByRole('button', { name: STRINGS.publicStatus.confirm }).click();
  await expect(page.getByText(STRINGS.publicStatus.approved)).toBeVisible();

  // Repair and a passed test by fixture.
  await record.repair(ref);
  await move(admin.actor, id, 'repair', 'testing');
  await record.test(ref, 'passed');
  await move(admin.actor, id, 'testing', 'handover');

  // Handover: the sticker is scanned once per item, then the ticket can close.
  const sticker = (await getTagUrl(admin.actor, id))!;
  await signIn(page, reception);
  await page.goto(`/tickets/${id}`);
  const handover = page.getByRole('button', { name: STRINGS.records.saveHandover });
  await expect(handover).toBeDisabled();
  const scanBox = page.getByLabel(STRINGS.records.scanLabel);
  // Two scans straight after each other, as a USB scanner sends them: neither may be lost.
  for (let n = 0; n < 2; n++) {
    await scanBox.fill(sticker);
    await scanBox.press('Enter');
  }
  await expect(page.getByRole('checkbox', { name: /^Tick /, checked: true })).toHaveCount(2);
  await expect(page.getByText(STRINGS.records.allTicked)).toBeVisible();
  await handover.click();
  await expect(page.getByText(STRINGS.nextStep.closed)).toBeVisible();
});
