import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { DEFAULT_STRINGS as STRINGS, fmt } from '@/shared/strings/en';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { signIn } from './helpers';

/** Q158: the setup wizard walks a new business through four steps in order, each with Back and Next. */
let admin: TestUser;

test.beforeAll(async () => {
  const businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  // Someone already on the staff, so step 2 has a name to list.
  await makeUser(businessId, 'reception');
});

test.afterAll(async () => {
  await closeDb();
});

const heading = (n: number, text: string) => fmt(STRINGS.common.numbered, { n, text });

test('setup goes from business details to staff, label size and the first ticket', async ({ page }) => {
  const text = STRINGS.welcome;
  await signIn(page, admin);
  await page.goto('/welcome');
  const steps = page.getByRole('navigation', { name: text.title });
  await expect(steps.getByRole('listitem')).toHaveCount(4);
  // No colour step any more: the colour stays in Settings.
  await expect(page.getByText('Colour', { exact: true })).toHaveCount(0);

  // 1. Business details, with the logo on the same step. The name is required: a red star says so.
  await expect(page.getByRole('heading', { name: heading(1, text.steps.details.title) })).toBeVisible();
  await expect(steps.getByRole('link', { name: new RegExp(text.steps.details.title) })).toHaveAttribute(
    'aria-current',
    'step',
  );
  await expect(page.getByRole('button', { name: STRINGS.settings.logoUpload })).toBeVisible();
  await page.getByLabel(STRINGS.settings.name, { exact: true }).fill('X');
  await page.getByRole('button', { name: text.saveNext }).click();
  // The reason is shown on the field, not only "check the highlighted fields".
  await expect(page.getByText(STRINGS.validation.nameTooShort)).toBeVisible();
  await page.getByLabel(STRINGS.settings.name, { exact: true }).fill('Fixit Corner');
  await page.getByLabel(STRINGS.settings.phone, { exact: true }).fill('+971 4 555 0101');
  await page.getByRole('button', { name: text.saveNext }).click();

  // 2. Staff.
  await expect(page).toHaveURL(/\/welcome\?step=staff$/);
  await expect(page.getByRole('heading', { name: heading(2, text.steps.staff.title) })).toBeVisible();
  await expect(steps.getByRole('link', { name: new RegExp(text.steps.details.title) })).toContainText(
    text.done,
  );
  // Staff already in the business are listed; anyone else is added with the same form as Admin, Staff.
  await expect(page.getByText('Test reception')).toBeVisible();
  await expect(page.getByRole('button', { name: STRINGS.users.add })).toBeVisible();
  await page.getByRole('link', { name: text.next, exact: true }).click();

  // 3. Label size: choosing one ticks the step.
  await expect(page).toHaveURL(/\/welcome\?step=label$/);
  await page
    .getByRole('button', { name: new RegExp(`^${text.labelUse}`) })
    .first()
    .click();
  await expect(page.getByText(text.labelUsed)).toBeVisible();
  await expect(steps.getByRole('link', { name: new RegExp(text.steps.label.title) })).toContainText(
    text.done,
  );
  await page.getByRole('link', { name: text.next, exact: true }).click();

  // 4. The first ticket, and Back returns to the step before.
  await expect(page).toHaveURL(/\/welcome\?step=ticket$/);
  await expect(page.getByRole('main').getByRole('link', { name: text.steps.ticket.action })).toHaveAttribute(
    'href',
    '/tickets/new',
  );
  await page.getByRole('link', { name: text.back, exact: true }).click();
  await expect(page).toHaveURL(/\/welcome\?step=label$/);

  // Everything stays editable later in Settings.
  await page.goto('/admin/settings');
  await expect(page.getByLabel(STRINGS.settings.name, { exact: true })).toHaveValue('Fixit Corner');
  await expect(page.getByLabel(STRINGS.settings.phone, { exact: true })).toHaveValue('+971 4 555 0101');
});
