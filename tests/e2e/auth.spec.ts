import { expect, test, type Page } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { openFullMenu, signOutFromMenu } from './helpers';

let admin: TestUser;
let newcomer: TestUser;

test.beforeAll(async () => {
  const businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  newcomer = await makeUser(businessId, 'reception', { mustChangePassword: true });
});

test.afterAll(async () => {
  await closeDb();
});

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.getByLabel(STRINGS.auth.email).fill(email);
  await page.getByLabel(STRINGS.auth.password).fill(password);
  await page.getByRole('button', { name: STRINGS.auth.submit }).click();
}

test('an unauthenticated visitor is sent to the login page', async ({ page }) => {
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
});

test('a wrong password shows an error and stays on the login page', async ({ page }) => {
  await signIn(page, admin.email, 'not-the-password');
  await expect(page.getByRole('alert').filter({ hasText: STRINGS.auth.invalidCredentials })).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test('an admin signs in, sees the dashboard and signs out', async ({ page }) => {
  await signIn(page, admin.email, admin.password);
  await expect(page).toHaveURL(/\/dashboard$/);
  // Who is signed in shows at the foot of the menu.
  await openFullMenu(page);
  await expect(page.getByText('Test admin').filter({ visible: true })).toBeVisible();
  await expect(page.getByText('Admin', { exact: true }).filter({ visible: true })).toBeVisible();
  await page.keyboard.press('Escape');

  await signOutFromMenu(page);
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/login$/);
});

test('a temporary password must be changed before anything else', async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== 'desktop', 'changes the account, so it runs once');
  await signIn(page, newcomer.email, newcomer.password);
  await expect(page).toHaveURL(/\/account\/password$/);
  await page.goto('/dashboard');
  await expect(page).toHaveURL(/\/account\/password$/);

  await page.getByLabel(STRINGS.password.newPassword, { exact: true }).fill('a-much-better-password');
  await page.getByLabel(STRINGS.password.confirmPassword).fill('a-much-better-password');
  await page.getByRole('button', { name: STRINGS.password.submit }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});
