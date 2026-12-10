import { expect, test, type Page } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { noSidewaysScroll, signIn, openMenuLink } from './helpers';

/** AT6: a label prints at the size set in its preset, and follows when the preset changes. */
let admin: TestUser;
let ticketId: string;

test.beforeEach(async () => {
  const businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  ticketId = (await makeTicket(businessId)).id;
});

test.afterAll(async () => {
  await closeDb();
});

const px = (mm: number) => (mm * 96) / 25.4;

async function expectLabelSize(page: Page, widthMm: number, heightMm: number) {
  const box = (await page.locator('.label').first().boundingBox())!;
  expect(box.width).toBeCloseTo(px(widthMm), 0);
  expect(box.height).toBeCloseTo(px(heightMm), 0);
  const pageRules = await page.evaluate(() =>
    Array.from(document.styleSheets)
      .flatMap((sheet) => Array.from(sheet.cssRules))
      .filter((rule) => rule instanceof CSSPageRule)
      .map((rule) => rule.cssText),
  );
  expect(pageRules.join(' ')).toContain(`size: ${widthMm}mm ${heightMm}mm`);
}

test('the printed label follows its preset', async ({ page }) => {
  await signIn(page, admin);
  await page.goto(`/tickets/${ticketId}`);
  await page.getByRole('link', { name: STRINGS.tag.print }).click();
  await expect(page).toHaveURL(/\/label$/);
  await expectLabelSize(page, 50, 25);
  await expect(page.locator('.label-qr svg')).toBeVisible();

  // On paper the app around the label disappears.
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('aside')).toBeHidden();
  await expect(page.getByRole('navigation', { name: STRINGS.nav.quick })).toBeHidden();
  await expect(page.getByRole('button', { name: STRINGS.labels.printNow })).toBeHidden();
  await page.emulateMedia({ media: null });

  await page.goto(`/tickets/${ticketId}/label?copies=3`);
  await expect(page.locator('.label')).toHaveCount(3);
  // As paper: one sheet per copy, each the size of the label, with no blank sheet at the end.
  const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  expect(pdf.match(/\/Type\s*\/Page(?!s)/g)).toHaveLength(3);
  const [, width, height] = /\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf)!;
  expect(Number(width)).toBeCloseTo((50 / 25.4) * 72, -0.5);
  expect(Number(height)).toBeCloseTo((25 / 25.4) * 72, -0.5);

  await page.goto('/admin/label-presets');
  const small = page.getByRole('form', { name: /^Small/ });
  await small.getByLabel(STRINGS.presets.qr).fill('40');
  await small.getByRole('button', { name: STRINGS.common.save }).click();
  await expect(small.getByText(STRINGS.presets.qrTooBig)).toBeVisible();
  await small.getByLabel(STRINGS.presets.width).fill('70');
  await small.getByLabel(STRINGS.presets.height).fill('40');
  await small.getByLabel(STRINGS.presets.qr).fill('30');
  await small.getByRole('button', { name: STRINGS.common.save }).click();
  await expect(small.getByRole('status')).toHaveText(STRINGS.presets.saved);
  await noSidewaysScroll(page);

  await page.goto(`/tickets/${ticketId}/label`);
  await expectLabelSize(page, 70, 40);
});

test('an admin renames a service type and picks its label size', async ({ page }) => {
  await signIn(page, admin);
  await openMenuLink(page, STRINGS.nav.admin);
  await page.getByRole('main').getByRole('link', { name: STRINGS.admin.serviceTypes }).click();

  const form = page.getByRole('form').first();
  await form.getByLabel(STRINGS.serviceTypes.name).fill('Gadgets');
  await form.getByLabel(STRINGS.serviceTypes.preset).selectOption({ index: 1 });
  await form.getByRole('button', { name: STRINGS.common.save }).click();
  await expect(form.getByRole('status')).toHaveText(STRINGS.presets.saved);
  await page.reload();
  await expect(page.getByRole('form', { name: 'Gadgets' })).toBeVisible();
  await noSidewaysScroll(page);
});
