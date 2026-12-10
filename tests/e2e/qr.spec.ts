import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { addNote } from '@/server/services/notes';
import { getTagUrl, getTrackingUrl } from '@/server/services/qr';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { noSidewaysScroll, resetScanLimit, signIn } from './helpers';

let businessId: string;
let admin: TestUser;
let technician: TestUser;

test.beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  technician = await makeUser(businessId, 'technician');
  await rawSql(sql`update businesses
    set branding = '{"displayName":"Corner Repairs","contact":{"phone":"04 000 0000"}}'::jsonb
    where id = ${businessId}`);
});

test.beforeEach(resetScanLimit);

test.afterAll(async () => {
  await closeDb();
});

async function taggedTicket() {
  const ticket = await makeTicket(businessId);
  await rawSql(sql`update tickets set item_identifier = 'MARK-SERIAL', problem_description = 'MARK-PROBLEM'
    where id = ${ticket.id}`);
  await rawSql(sql`update customers set full_name = 'MARK-CUSTOMER' where id = ${ticket.customerId}`);
  await addNote(admin.actor, { ticketId: ticket.id, body: 'MARK-NOTE' });
  // The QR holds the staff address; the customer has a different link (PLAN Q77, Q88).
  const staffPath = new URL((await getTagUrl(admin.actor, ticket.id))!).pathname;
  return { ...ticket, staffPath, path: new URL((await getTrackingUrl(admin.actor, ticket.id))!).pathname };
}

test('a customer who scans the tag sees the status and nothing internal', async ({ page }) => {
  const ticket = await taggedTicket();
  const response = await page.goto(ticket.path);

  expect(response?.status()).toBe(200);
  expect(response?.headers()['referrer-policy']).toBe('no-referrer');
  const html = await response!.text();
  for (const marker of ['MARK-NOTE', 'MARK-SERIAL', 'MARK-PROBLEM', 'MARK-CUSTOMER', '+9715']) {
    expect(html).not.toContain(marker);
  }
  await expect(page.getByText('Corner Repairs')).toBeVisible();
  await expect(page.getByText('Laptop')).toBeVisible();
  await expect(page.getByRole('link', { name: '04 000 0000' })).toBeVisible();
  await noSidewaysScroll(page);
});

test('staff who scan the tag land on the ticket, if they may see it', async ({ page }) => {
  const ticket = await taggedTicket();
  await page.goto(ticket.staffPath);
  await expect(page).toHaveURL(/\/login\?next=\/s\//);
  await signIn(page, admin);
  await page.goto(ticket.staffPath);
  await expect(page).toHaveURL(new RegExp(`/tickets/${ticket.id}$`));

  await signIn(page, technician);
  await page.goto(ticket.staffPath);
  await expect(page.getByRole('heading', { name: STRINGS.scan.notHereTitle })).toBeVisible();
});

test('a switched-off tag and a made-up one look the same', async ({ page }) => {
  const ticket = await taggedTicket();
  await signIn(page, admin);
  await page.goto(`/tickets/${ticket.id}`);
  await page.getByText(STRINGS.tag.revoke, { exact: true }).click();
  await page.getByRole('button', { name: STRINGS.tag.confirmRevoke }).click();
  await expect(page.getByText(STRINGS.tag.off)).toBeVisible();
  // The customer link has its own token since M18 (Q88), so it is switched off on its own.
  await page.getByText(STRINGS.trackingPanel.revoke, { exact: true }).click();
  await page.getByRole('button', { name: STRINGS.trackingPanel.confirmRevoke }).click();
  await expect(page.getByText(STRINGS.trackingPanel.off)).toBeVisible();
  await noSidewaysScroll(page);

  await page.context().clearCookies();
  for (const path of [ticket.path, '/t/not-a-tag']) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(page.getByRole('heading', { name: STRINGS.publicStatus.invalidTitle })).toBeVisible();
    await expect(page.getByText('Corner Repairs')).toHaveCount(0);
  }
});

test('too many scans from one address are refused', async ({ request }) => {
  const statuses: number[] = [];
  for (let i = 0; i < 12 && statuses.at(-1) !== 429; i++) {
    statuses.push((await request.get('/t/not-a-tag')).status());
  }
  expect(statuses[0]).toBe(200);
  expect(statuses.at(-1)).toBe(429);
  const refused = await request.get('/t/not-a-tag');
  expect(refused.headers()['retry-after']).toBe('60');
  expect(await refused.text()).toContain(STRINGS.publicStatus.busyTitle);
});
