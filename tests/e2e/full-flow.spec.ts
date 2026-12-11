/** AT1 through the screens, with a separate sign-in for each role. */
import { expect, test, type Page } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { noSidewaysScroll, signIn } from './helpers';

let reception: TestUser;
let manager: TestUser;
let technician: TestUser;

test.beforeAll(async () => {
  const businessId = await makeBusiness();
  reception = await makeUser(businessId, 'reception');
  manager = await makeUser(businessId, 'manager');
  technician = await makeUser(businessId, 'technician');
});

test.afterAll(async () => {
  await closeDb();
});

const click = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

async function saveTestResult(page: Page, outcome: string) {
  await page.getByLabel(outcome, { exact: true }).check();
  await click(page, STRINGS.records.saveTest);
}

test('one ticket goes from intake to collection', async ({ page }) => {
  await signIn(page, reception);
  await page.goto('/tickets/new');
  await page.getByLabel(STRINGS.intake.phoneLookup).fill('050 111 2233');
  await page.getByRole('button', { name: STRINGS.intake.find }).click();
  await page.getByLabel(STRINGS.customers.fullName).fill('Omar Haddad');
  await page.getByLabel(STRINGS.customers.email).fill('omar.haddad@example.com');
  await page.getByLabel('Laptop & electronics repair').check();
  await page.getByLabel(STRINGS.tickets.itemType).fill('Laptop');
  await page.getByLabel(STRINGS.tickets.problem).fill('Does not charge');
  await click(page, STRINGS.intake.submit);
  await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]{36}\?new=1$/);
  const url = page.url();

  await signIn(page, manager);
  await page.goto(url);
  await page.getByLabel(STRINGS.nextStep.technician).selectOption(technician.userId);
  await click(page, 'Start inspection');
  await expect(page.getByText('Moved to Inspection')).toBeVisible();

  await signIn(page, technician);
  await page.goto(url);
  await page.getByLabel(STRINGS.records.findings).fill('Charging port is broken');
  await click(page, STRINGS.records.saveFindings);
  await click(page, 'Inspection done');
  await page.locator('#line-0-description').fill('Charging port');
  await page.locator('#line-0-unitPrice').fill('220');
  await click(page, STRINGS.records.saveEstimate);
  await click(page, 'Send for approval');
  await expect(page.getByText('Moved to Approval')).toBeVisible();

  await signIn(page, reception);
  await page.goto(url);
  await page.getByLabel(STRINGS.records.approved, { exact: true }).check();
  await click(page, STRINGS.records.saveDecision);
  await expect(page.getByText('Moved to Repair')).toBeVisible();

  await signIn(page, technician);
  await page.goto(url);
  await page.getByLabel(STRINGS.records.repairNotes).fill('Replaced the port');
  await click(page, STRINGS.records.saveRepair);
  await click(page, 'Repair done');
  await page.getByLabel(STRINGS.records.testNotes).fill('Still no charge');
  await saveTestResult(page, STRINGS.records.failed);

  // Back in repair, the form is fresh and the earlier work is still listed.
  await expect(page.getByLabel(STRINGS.records.repairNotes)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Repair done' })).toBeDisabled();
  await page.getByLabel(STRINGS.records.repairNotes).fill('Resoldered the connector');
  await click(page, STRINGS.records.saveRepair);
  await click(page, 'Repair done');
  await saveTestResult(page, STRINGS.records.passed);
  await expect(page.getByText('Moved to Handover')).toBeVisible();

  await signIn(page, reception);
  await page.goto(url);
  await expect(page.getByLabel(STRINGS.records.collectedBy)).toHaveValue('Omar Haddad');
  // Since M17 every item is ticked (by scan or by hand) before the ticket can close.
  // The box is ticked once the server has saved it, so click and wait rather than check().
  const tick = page.getByRole('checkbox', { name: /^Tick / });
  await tick.click();
  await expect(tick).toBeChecked();
  await expect(page.getByText(STRINGS.records.allTicked)).toBeVisible();
  await click(page, STRINGS.records.saveHandover);
  await expect(page.getByText(STRINGS.nextStep.closed)).toBeVisible();

  const history = page.locator('section', {
    has: page.getByRole('heading', { name: STRINGS.timeline.title }),
  });
  for (const line of [
    STRINGS.timeline.created,
    'Moved to Inspection',
    STRINGS.timeline.inspectionRecorded,
    'Estimate approved by Omar Haddad',
    STRINGS.timeline.testFailed,
    STRINGS.timeline.testPassed,
    'Collected by Omar Haddad',
    STRINGS.timeline.closed,
  ]) {
    await expect(history.getByText(line).first()).toBeVisible();
  }
  // A closed ticket can only be read; reception may not reopen it.
  await expect(page.getByRole('button', { name: /^Change:/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Reopen' })).toHaveCount(0);
  await noSidewaysScroll(page);

  await signIn(page, manager);
  await page.goto(url);
  await expect(page.getByRole('button', { name: 'Reopen' })).toBeEnabled();
});
