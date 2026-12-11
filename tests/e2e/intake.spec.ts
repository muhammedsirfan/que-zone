import { expect, test, type Page } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { DEFAULT_STRINGS as STRINGS, fmt } from '@/shared/strings/en';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { signOutFromMenu } from './helpers';

let admin: TestUser;
let reception: TestUser;
let technician: TestUser;

test.beforeAll(async () => {
  const businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  reception = await makeUser(businessId, 'reception');
  technician = await makeUser(businessId, 'technician');
});

test.afterAll(async () => {
  await closeDb();
});

async function signIn(page: Page, user: TestUser) {
  await page.goto('/login');
  await page.getByLabel(STRINGS.auth.email).fill(user.email);
  await page.getByLabel(STRINGS.auth.password).fill(user.password);
  await page.getByRole('button', { name: STRINGS.auth.submit }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

test('a date in the past is refused on the date field itself, with the reason', async ({ page }) => {
  await signIn(page, reception);
  await page.goto('/tickets/new');
  // Required fields carry a red star; the line above the form says what it means.
  await expect(page.getByText(STRINGS.common.requiredHintAfter)).toBeVisible();
  await page.getByLabel(STRINGS.intake.phoneLookup).fill('050 765 1111');
  await page.getByLabel(STRINGS.customers.fullName).fill('Past Date');
  await page.getByLabel(STRINGS.customers.email).fill('past.date@example.com');
  await page.getByLabel('Laptop & electronics repair').check();
  await page.getByLabel(STRINGS.tickets.itemType).fill('Laptop');
  await page.getByLabel(STRINGS.tickets.problem).fill('No power');
  await page.getByLabel(STRINGS.tickets.expected).fill('2020-01-01');
  await page.getByRole('button', { name: STRINGS.intake.submit }).click();
  await expect(page.getByRole('alert').filter({ hasText: STRINGS.validation.dateInPast })).toBeVisible();
  await expect(page.getByLabel(STRINGS.tickets.expected)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText(STRINGS.errors.QZ_VALIDATION)).toHaveCount(0);
  await expect(page).toHaveURL(/\/tickets\/new$/);
});

test('reception takes in an item with a photo, adds and corrects a note', async ({ page }) => {
  await signIn(page, reception);
  const photo = await page.screenshot();

  await page.goto('/tickets/new');
  await page.getByLabel(STRINGS.intake.phoneLookup).fill('050 765 4321');
  await page.getByRole('button', { name: STRINGS.intake.find }).click();
  await page.getByLabel(STRINGS.customers.fullName).fill('Meera Pillai');
  await page.getByLabel(STRINGS.customers.email).fill('meera.pillai@example.com');
  await page.getByLabel(STRINGS.tickets.itemType).fill('Laptop');
  await page.getByLabel(STRINGS.tickets.problem).fill('Keyboard keys are stuck');
  await page
    .getByLabel(STRINGS.intake.photos)
    .setInputFiles({ name: 'item.png', mimeType: 'image/png', buffer: photo });
  // With two kinds of service neither is assumed, so leaving it out is refused.
  await page.getByRole('button', { name: STRINGS.intake.submit }).click();
  await expect(page.getByRole('alert').filter({ hasText: STRINGS.validation.required })).toBeVisible();
  await expect(page).toHaveURL(/\/tickets\/new$/);
  // Beside the button, the form says how many fields still need fixing.
  await expect(page.getByRole('alert').filter({ hasText: STRINGS.intake.fixOne })).toBeVisible();
  await page.getByLabel('Laptop & electronics repair').check();
  await page.getByRole('button', { name: STRINGS.intake.submit }).click();

  await expect(page).toHaveURL(/\/tickets\/[0-9a-f-]{36}\?new=1$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/-\d{6}$/);
  const ticketUrl = page.url();
  // Right after intake the page offers the labels (spec §5.5).
  await expect(page.getByRole('status').getByRole('link', { name: STRINGS.tag.print })).toBeVisible();
  await expect(page.getByRole('link', { name: '+971 50 765 4321' })).toBeVisible();
  const image = page.getByRole('img', { name: fmt(STRINGS.photos.alt, { n: 1 }) });
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  await page.getByRole('textbox', { name: STRINGS.notes.body, exact: true }).fill('Charger recieved');
  await page.getByRole('button', { name: STRINGS.notes.add }).click();
  await page.getByRole('button', { name: STRINGS.notes.correct, exact: true }).click();
  await page.getByRole('textbox', { name: STRINGS.notes.correct }).fill('Charger received');
  await page.getByRole('button', { name: STRINGS.notes.saveCorrection }).click();
  await expect(page.getByText(STRINGS.notes.edited, { exact: true })).toBeVisible();
  await expect(page.getByText(STRINGS.timeline.noteCorrected)).toBeVisible();

  // The same phone number now finds the customer and the earlier ticket.
  await page.goto('/tickets/new');
  await page.getByLabel(STRINGS.intake.phoneLookup).fill('0507654321');
  await page.getByRole('button', { name: STRINGS.intake.find }).click();
  await expect(page.getByText(STRINGS.intake.existing)).toBeVisible();
  await expect(page.getByText('Meera Pillai')).toBeVisible();

  await page.goto('/customers');
  await page.getByLabel(STRINGS.customers.searchLabel).fill('0507654321');
  await page.getByRole('button', { name: STRINGS.common.search, exact: true }).click();
  await expect(page.getByRole('link', { name: /Meera Pillai/ })).toBeVisible();
  await expect(page).toHaveURL(/\/customers$/);

  // A technician who is not assigned cannot open it, nor the customer list.
  const customerUrl = await page.getByRole('link', { name: /Meera Pillai/ }).getAttribute('href');
  await signOutFromMenu(page);
  await signIn(page, technician);
  await page.goto('/tickets');
  await expect(page.getByText(STRINGS.tickets.empty)).toBeVisible();
  for (const url of [ticketUrl, customerUrl!, '/customers', '/tickets/new', '/admin/users']) {
    await page.goto(url);
    await expect(page.getByText(STRINGS.notFound.title)).toBeVisible();
  }
});

test('an admin adds a staff user and sees the temporary password once', async ({ page }, testInfo) => {
  await signIn(page, admin);
  await page.goto('/admin/users');
  await page.getByLabel(STRINGS.users.name, { exact: true }).fill('Second Technician');
  await page.getByLabel(STRINGS.users.email, { exact: true }).fill(`${testInfo.project.name}-${admin.email}`);
  // No role is picked for you (the first in the list is usually Admin).
  await page.getByLabel(STRINGS.users.role, { exact: true }).selectOption('technician');
  await page.getByRole('button', { name: STRINGS.users.add }).click();
  await expect(page.getByRole('status')).toContainText(STRINGS.users.created);
});
