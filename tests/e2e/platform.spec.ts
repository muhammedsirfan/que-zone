import { randomBytes, randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { PLATFORM_ADMIN_FLAG } from '@/server/services/tenancy';
import { createAuthUser } from '@/server/services/users';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness } from '../fixtures';
import { noSidewaysScroll, openMenuLink } from './helpers';

/** M28: the super admin portal: every page in the menu, the company list and a company's tabs. */
const owner = {
  email: `owner-${randomUUID().slice(0, 12)}@example.test`,
  password: randomBytes(12).toString('base64url'),
};
let businessId: string;

test.beforeAll(async () => {
  await createAuthUser(owner.email, owner.password, { [PLATFORM_ADMIN_FLAG]: true });
  businessId = await makeBusiness();
});

test.afterAll(async () => {
  await closeDb();
});

async function signInOwner(page: Page) {
  await page.context().clearCookies();
  await page.goto('/login');
  await page.getByLabel(STRINGS.auth.email).fill(owner.email);
  await page.getByLabel(STRINGS.auth.password).fill(owner.password);
  await page.getByRole('button', { name: STRINGS.auth.submit }).click();
  await expect(page).toHaveURL(/\/platform$/);
}

async function accessible(page: Page) {
  await page.waitForLoadState('networkidle');
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${page.url()}: ${v.id} at ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(serious).toEqual([]);
}

test('every platform page opens from the menu and is accessible', async ({ page }) => {
  test.setTimeout(120_000);
  await signInOwner(page);
  const t = STRINGS.platform;
  await expect(page.getByRole('heading', { level: 1, name: t.nav.companies })).toBeVisible();
  await accessible(page);
  const pages = [
    [t.nav.list, t.list.title],
    [t.nav.billing, t.billingPage.title],
    [t.nav.voice, t.voicePage.title],
    [t.nav.plans, t.plans.title],
    [t.nav.types, t.types.title],
    [t.nav.activity, t.activityPage.title],
    [t.nav.system, t.systemPage.title],
  ] as const;
  for (const [link, heading] of pages) {
    await openMenuLink(page, link);
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await noSidewaysScroll(page);
    await accessible(page);
  }
});

test('the company list finds a company, and its page opens on each tab', async ({ page }) => {
  await signInOwner(page);
  await page.goto('/platform/companies');
  const t = STRINGS.platform;
  await page.getByLabel(t.overview.find).fill('Test t-');
  await page.getByRole('button', { name: t.list.filter }).click();
  await expect(page).toHaveURL(/q=Test/);
  await page.goto(`/platform/companies/${businessId}`);
  const tabs = page.getByRole('navigation', { name: t.tabs.label });
  for (const tab of [t.tabs.billing, t.tabs.voice, t.tabs.activity, t.tabs.overview]) {
    await tabs.getByRole('link', { name: tab, exact: true }).click();
    await expect(tabs.getByRole('link', { name: tab, exact: true })).toHaveAttribute('aria-current', 'page');
    await noSidewaysScroll(page);
  }
  await accessible(page);
  // The portal never shows ticket content, only counts.
  await expect(page.getByText(t.company.privacy)).toBeVisible();
});
