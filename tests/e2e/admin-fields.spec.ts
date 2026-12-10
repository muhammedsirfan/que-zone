import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser } from '../fixtures';
import { signIn, openMenuLink } from './helpers';

test.afterAll(async () => {
  await closeDb();
});

test('an admin adds, changes, switches off and restores a question', async ({ page }) => {
  const businessId = await makeBusiness('electronics');
  const admin = await makeUser(businessId, 'admin');
  await signIn(page, admin);
  await openMenuLink(page, STRINGS.nav.admin);
  await page.getByRole('main').getByRole('link', { name: STRINGS.admin.fields }).click();

  // A choice question needs choices.
  const add = page.getByRole('form', { name: STRINGS.fields.add }).first();
  await add.getByLabel(STRINGS.fields.label).fill('Condition');
  await add.getByLabel(STRINGS.fields.type).selectOption('select');
  await add.getByLabel(STRINGS.fields.options).fill('Good\nWorn');
  await add.getByLabel(STRINGS.fields.public).check();
  await add.getByRole('button', { name: STRINGS.fields.add }).click();
  await expect(add.getByRole('status')).toHaveText(STRINGS.fields.added);

  const saved = page.getByRole('form', { name: 'Condition' });
  await expect(saved.getByLabel(STRINGS.fields.type)).toBeDisabled();
  await saved.getByLabel(STRINGS.fields.label).fill('Condition on arrival');
  await saved.getByRole('button', { name: STRINGS.fields.save }).click();
  await expect(saved.getByRole('status')).toHaveText(STRINGS.fields.saved);

  await page
    .getByRole('form', { name: 'Condition on arrival' })
    .getByRole('button', { name: STRINGS.fields.archive })
    .click();
  await expect(page.getByRole('heading', { name: STRINGS.fields.archived })).toBeVisible();
  await page
    .getByRole('form', { name: 'Condition on arrival' })
    .getByRole('button', { name: STRINGS.fields.restore })
    .click();
  await expect(page.getByRole('heading', { name: STRINGS.fields.archived })).toHaveCount(0);
});

test('reception does not see the questions screen', async ({ page }) => {
  const businessId = await makeBusiness();
  const reception = await makeUser(businessId, 'reception');
  await signIn(page, reception);
  // Reception has an Admin menu since M21 (callbacks), but not the questions screen.
  await page.goto('/admin');
  await expect(page.getByRole('link', { name: new RegExp(STRINGS.admin.fields) })).toHaveCount(0);
  const response = await page.goto('/admin/fields');
  expect(response?.status()).toBe(404);
});
