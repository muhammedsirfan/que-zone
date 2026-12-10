import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { setHold } from '@/server/services/workflow';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move } from '../fixtures/records';
import { noSidewaysScroll, signIn } from './helpers';

let admin: TestUser;
let inspected: string;
let waiting: string;

test.beforeAll(async () => {
  const businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  const technician = await makeUser(businessId, 'technician');
  inspected = (await makeTicket(businessId, { technicianId: technician.userId })).id;
  waiting = (await makeTicket(businessId)).id;
  await move(admin.actor, inspected, 'intake', 'inspection');
});

test.afterAll(async () => {
  await closeDb();
});

test('a dashboard card opens the matching list, and search narrows it', async ({ page }) => {
  const link = (id: string) => page.locator(`a[href="/tickets/${id}"]`);
  await signIn(page, admin);

  await page.getByRole('link', { name: /Inspection 1/ }).click();
  await expect(page).toHaveURL(/stage=inspection/);
  await expect(link(inspected)).toBeVisible();
  await expect(link(waiting)).toHaveCount(0);

  await page.getByRole('link', { name: STRINGS.search.clear }).click();
  await expect(link(waiting)).toBeVisible();
  await page.getByLabel(STRINGS.search.label).fill('T-2');
  await page.getByRole('button', { name: STRINGS.common.search, exact: true }).click();
  await expect(link(waiting)).toBeVisible();
  await expect(link(inspected)).toHaveCount(0);

  await page.getByLabel(STRINGS.search.label).fill('');
  await page.getByText(STRINGS.search.filters).click();
  await page.getByLabel(STRINGS.search.onHold).check();
  await page.getByRole('button', { name: STRINGS.common.search, exact: true }).click();
  await expect(page.getByText(STRINGS.search.noMatch)).toBeVisible();
  await noSidewaysScroll(page);

  // A hand-typed address with nonsense in it still works.
  const response = await page.goto('/tickets?technician=nobody&from=never');
  expect(response?.status()).toBe(200);
  await expect(link(waiting)).toBeVisible();
});

test('a quick list opens in one click and keeps the full filters closed', async ({ page }) => {
  const businessId = await makeBusiness();
  const owner = await makeUser(businessId, 'admin');
  await signIn(page, owner);
  await page.goto('/tickets');
  const quick = page.getByRole('navigation', { name: STRINGS.tickets.quick });
  await quick.getByRole('link', { name: STRINGS.search.overdue }).click();
  await expect(page).toHaveURL(/overdue=1/);
  await expect(quick.getByRole('link', { name: STRINGS.search.overdue })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByLabel(STRINGS.search.stage)).toBeHidden();
  await noSidewaysScroll(page);
});

test('home lists a ticket once, even when it is both on hold and mine', async ({ page }) => {
  const businessId = await makeBusiness();
  const owner = await makeUser(businessId, 'admin');
  const { id } = await makeTicket(businessId, { technicianId: owner.userId });
  const moved = await move(owner.actor, id, 'intake', 'inspection');
  await setHold(owner.actor, {
    ticketId: id,
    expectedVersion: moved.ticket.version,
    reason: 'waiting_parts',
  });

  await signIn(page, owner);
  await expect(page.getByRole('heading', { name: STRINGS.dashboard.shop.attention })).toBeVisible();
  await expect(page.getByRole('heading', { name: STRINGS.dashboard.onHold, level: 3 })).toBeVisible();
  await expect(page.getByRole('heading', { name: STRINGS.dashboard.mine, level: 3 })).toHaveCount(0);
  await expect(page.locator(`a[href="/tickets/${id}"]`)).toHaveCount(1);
  await noSidewaysScroll(page);
});
