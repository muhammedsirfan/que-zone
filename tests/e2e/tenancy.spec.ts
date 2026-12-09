/** AT4 through the screens and the API: business A cannot reach business B. */
import { expect, test } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { signIn } from './helpers';

let adminA: TestUser;
let mine: string;
let theirs: string;

test.beforeAll(async () => {
  const [a, b] = [await makeBusiness(), await makeBusiness()];
  adminA = await makeUser(a, 'admin');
  mine = (await makeTicket(a)).id;
  theirs = (await makeTicket(b)).id;
});

test.afterAll(async () => {
  await closeDb();
});

test('the API needs a signed-in user', async ({ request }) => {
  for (const url of ['/api/v1/tickets', `/api/v1/tickets/${theirs}`]) {
    expect((await request.get(url)).status()).toBe(401);
  }
});

test('another business is not reachable by address or API', async ({ page }) => {
  await signIn(page, adminA);

  const response = await page.goto(`/tickets/${theirs}`);
  expect(response?.status()).toBe(404);
  await expect(page.getByText(STRINGS.notFound.title)).toBeVisible();

  expect((await page.request.get(`/api/v1/tickets/${theirs}`)).status()).toBe(404);
  expect((await page.request.get('/api/v1/tickets/nonsense')).status()).toBe(404);
  expect((await page.request.get('/api/v1/tickets?before=-1')).status()).toBe(422);

  const own = await page.request.get(`/api/v1/tickets/${mine}`);
  expect(own.status()).toBe(200);
  expect(own.headers()['cache-control']).toContain('no-store');
  expect((await own.json()).data.id).toBe(mine);

  const list = await (await page.request.get('/api/v1/tickets')).json();
  expect(list.data.tickets.map((t: { id: string }) => t.id)).toEqual([mine]);
});
