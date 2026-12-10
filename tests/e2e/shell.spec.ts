import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser } from '../fixtures';
import { noSidewaysScroll, openMenuLink, signIn } from './helpers';

test.afterAll(async () => {
  await closeDb();
});

const menu = (page: import('@playwright/test').Page) =>
  page.getByRole('navigation', { name: STRINGS.nav.label });

test('an admin finds every settings page in the menu, and the open one is marked', async ({ page }) => {
  const admin = await makeUser(await makeBusiness(), 'admin');
  await signIn(page, admin);
  await page.goto('/admin/steps');
  if ((page.viewportSize()?.width ?? 1280) < 1024) {
    await page.getByRole('button', { name: STRINGS.nav.more }).click();
  }
  const current = menu(page).getByRole('link', { name: STRINGS.admin.steps });
  await expect(current).toBeVisible();
  await expect(current).toHaveAttribute('aria-current', 'page');
  await expect(menu(page).getByRole('link', { name: STRINGS.admin.users })).toBeVisible();
  await noSidewaysScroll(page);
});

test('a technician sees only their own places, with no settings', async ({ page }) => {
  const businessId = await makeBusiness();
  const technician = await makeUser(businessId, 'technician');
  await signIn(page, technician);
  if ((page.viewportSize()?.width ?? 1280) < 1024) {
    await page.getByRole('button', { name: STRINGS.nav.more }).click();
  }
  await expect(menu(page).getByRole('link', { name: STRINGS.nav.scan, exact: true })).toBeVisible();
  await expect(menu(page).getByRole('link', { name: STRINGS.nav.admin, exact: true })).toHaveCount(0);
  await expect(menu(page).getByRole('link', { name: STRINGS.nav.reports, exact: true })).toHaveCount(0);
});

test('menu links take you to the page', async ({ page }) => {
  const admin = await makeUser(await makeBusiness(), 'admin');
  await signIn(page, admin);
  await openMenuLink(page, STRINGS.nav.customers);
  await expect(page).toHaveURL(/\/customers$/);
  await expect(page.getByRole('heading', { level: 1, name: STRINGS.customers.title })).toBeVisible();
});

test.describe('phone', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 1280) >= 1024, 'phone only');

  test('"More" opens the whole menu and Escape closes it', async ({ page }) => {
    const admin = await makeUser(await makeBusiness(), 'admin');
    await signIn(page, admin);
    const quick = page.getByRole('navigation', { name: STRINGS.nav.quick });
    await expect(quick.getByRole('link')).toHaveCount(4);
    await quick.getByRole('button', { name: STRINGS.nav.more }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
  });
});

test.describe('computer', () => {
  test.skip(({ viewport }) => (viewport?.width ?? 1280) < 1024, 'computer only');

  test('a narrow menu stays narrow after a reload', async ({ page }) => {
    const admin = await makeUser(await makeBusiness(), 'admin');
    await signIn(page, admin);
    await page.getByRole('button', { name: STRINGS.nav.fold }).click();
    await page.reload();
    await expect(page.getByRole('button', { name: STRINGS.nav.unfold })).toBeVisible();
    expect((await page.locator('aside').boundingBox())!.width).toBeLessThan(100);
  });
});
