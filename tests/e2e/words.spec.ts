import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { signIn } from './helpers';

test.afterAll(async () => {
  await closeDb();
});

test('a business that renames its words sees them everywhere, and no raw token', async ({ page }) => {
  const businessId = await makeBusiness();
  const admin = await makeUser(businessId, 'admin');
  await makeUser(businessId, 'technician');
  const ticket = await makeTicket(businessId);

  await signIn(page, admin);
  await page.goto('/admin/settings');
  const word = (key: string, form: 'one' | 'many') => page.locator(`[name="word.${key}.${form}"]`);
  await word('technician', 'one').fill('mechanic');
  await word('technician', 'many').fill('mechanics');
  await word('ticket', 'one').fill('job card');
  await word('ticket', 'many').fill('job cards');
  await page.getByRole('button', { name: STRINGS.common.save }).click();
  await expect(page.getByRole('status')).toHaveText(STRINGS.presets.saved);

  await page.goto('/tickets/new');
  await expect(page.getByRole('heading', { name: 'New job card' })).toBeVisible();
  await expect(page.getByLabel('Mechanic')).toBeVisible();

  for (const path of [
    '/dashboard',
    '/tickets',
    `/tickets/${ticket.id}`,
    '/tickets/new',
    '/customers',
    '/admin',
    '/admin/settings',
    '/admin/service-types',
    '/admin/label-presets',
  ]) {
    await page.goto(path);
    await expect(page.locator('main')).toBeVisible();
    // No raw {item}-style token may reach a screen, whatever the words are.
    expect(await page.locator('body').innerText()).not.toMatch(/\{(item|ticket|technician|repair)s?\}/i);
    expect(await page.title()).not.toMatch(/[{}]/);
  }

  await page.goto('/tickets');
  await expect(page.getByRole('link', { name: 'Job cards' })).toBeVisible();
});

test('words that look like a token or markup are refused', async ({ page }) => {
  const admin = await makeUser(await makeBusiness(), 'admin');
  await signIn(page, admin);
  await page.goto('/admin/settings');
  await page.locator('[name="word.item.one"]').fill('{item}');
  await page.getByRole('button', { name: STRINGS.common.save }).click();
  await expect(page.getByRole('alert').first()).toBeVisible();
  await expect(page.getByRole('status')).toHaveCount(0);
});
