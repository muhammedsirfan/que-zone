import { expect, type Page } from '@playwright/test';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { rawSql, sql, type TestUser } from '../fixtures';

/** Signs in as the user, signing out whoever was there before. */
export async function signIn(page: Page, user: TestUser) {
  await page.context().clearCookies();
  await page.goto('/login');
  await page.getByLabel(STRINGS.auth.email).fill(user.email);
  await page.getByLabel(STRINGS.auth.password).fill(user.password);
  await page.getByRole('button', { name: STRINGS.auth.submit }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

export async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/** The whole suite scans tags from one address, so a test that opens one starts with an empty count. */
export async function resetScanLimit() {
  await rawSql(sql`delete from rate_limit_buckets where key like 't:%'`);
}
