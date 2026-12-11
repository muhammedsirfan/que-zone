/** S1 and S2 (staff phone app): bearer sign-in and the app's routes, through a real server. */
import { expect, test, type APIRequestContext } from '@playwright/test';
import { closeDb } from '@/server/db/system';
import { accessToken, makeBusiness, makeUser, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { signIn } from './helpers';

let a: string;
let b: string;
let adminA: TestUser;
let adminB: TestUser;
let mine: string;
let theirs: string;
let token: string;

test.beforeAll(async () => {
  [a, b] = [await makeBusiness(), await makeBusiness()];
  [adminA, adminB] = [await makeUser(a, 'admin'), await makeUser(b, 'admin')];
  mine = (await makeTicket(a)).id;
  theirs = (await makeTicket(b)).id;
  token = await accessToken(adminA);
});

test.afterAll(async () => {
  await closeDb();
});

const auth = (bearer: string, business?: string) => ({
  Authorization: `Bearer ${bearer}`,
  ...(business ? { 'X-Business-Id': business } : {}),
});

async function call(
  request: APIRequestContext,
  method: 'GET' | 'POST' | 'DELETE',
  url: string,
  data?: object,
) {
  const response = await request.fetch(url, { method, headers: auth(token, a), data });
  return { status: response.status(), body: await response.json() };
}

test('S1: a bearer token gets the same answers as the session cookie', async ({ page, request }) => {
  const me = await call(request, 'GET', '/api/v1/me');
  expect(me.status).toBe(200);
  expect(me.body.data).toMatchObject({
    userId: adminA.userId,
    email: adminA.email,
    business: { id: a },
    memberships: [{ businessId: a }],
  });
  expect(me.body.data.permissions['ticket.read']).toBeTruthy();
  expect(me.body.data.vocabulary).toBeTruthy();

  const byToken = await (await request.get('/api/v1/tickets', { headers: auth(token) })).json();
  await signIn(page, adminA);
  const byCookie = await (await page.request.get('/api/v1/tickets')).json();
  expect(byToken.data).toEqual(byCookie.data);
  expect(byToken.data.tickets.map((t: { id: string }) => t.id)).toEqual([mine]);
});

test('S1: a bad token, another company or another business is refused', async ({ request }) => {
  expect((await request.get('/api/v1/me', { headers: auth('not-a-token') })).status()).toBe(401);
  expect((await request.get('/api/v1/me', { headers: auth(token, b) })).status()).toBe(401);
  expect((await request.get(`/api/v1/tickets/${theirs}`, { headers: auth(token) })).status()).toBe(404);
  const other = await request.get('/api/v1/tickets', { headers: auth(await accessToken(adminB), b) });
  expect((await other.json()).data.tickets.map((t: { id: string }) => t.id)).toEqual([theirs]);
});

test('S2: the reads answer in the phone app shapes', async ({ request }) => {
  const dashboard = await call(request, 'GET', '/api/v1/dashboard');
  expect(dashboard.status).toBe(200);
  expect(dashboard.body.data.counts.stages.length).toBeGreaterThan(0);
  expect(dashboard.body.data.latest.map((t: { id: string }) => t.id)).toEqual([mine]);
  expect(dashboard.body.data.myJobs).toEqual([]);

  expect((await call(request, 'GET', '/api/v1/stages')).body.data.length).toBeGreaterThan(0);
  expect((await call(request, 'GET', '/api/v1/service-types')).body.data.length).toBeGreaterThan(0);
  expect(Array.isArray((await call(request, 'GET', '/api/v1/technicians')).body.data)).toBe(true);
  expect((await call(request, 'GET', '/api/v1/tickets?mine=1')).body.data.tickets).toEqual([]);

  const ticket = (await call(request, 'GET', `/api/v1/tickets/${mine}`)).body.data;
  expect(ticket).toMatchObject({ id: mine, items: expect.any(Array), editWindow: expect.any(Object) });

  const records = (await call(request, 'GET', `/api/v1/tickets/${mine}/records`)).body.data;
  expect(Object.keys(records.canAdd).sort()).toEqual(
    ['approval', 'estimate', 'handover', 'inspection', 'repair', 'test'].sort(),
  );
  expect(records).toMatchObject({ inspection: null, estimate: null, repair: [], test: [] });
  expect(typeof records.taxRateBp).toBe('number');

  expect(Array.isArray((await call(request, 'GET', `/api/v1/tickets/${mine}/moves`)).body.data)).toBe(true);
  expect(Array.isArray((await call(request, 'GET', `/api/v1/tickets/${mine}/timeline`)).body.data)).toBe(
    true,
  );
  expect((await call(request, 'GET', `/api/v1/tickets/${mine}/photos`)).body.data).toEqual([]);

  const search = await call(request, 'POST', '/api/v1/search', { q: ticket.ticketNumber });
  expect(search.body.data.tickets.map((t: { id: string }) => t.id)).toEqual([mine]);

  const lookup = await call(request, 'POST', '/api/v1/customers/lookup', { phone: '0509990001' });
  expect(lookup).toEqual({ status: 200, body: { ok: true, data: null } });
  expect((await call(request, 'GET', '/api/v1/scan/not-a-sticker')).body.data).toBeNull();
});

test('S2: writes go through the same services as the web forms', async ({ request }) => {
  const note = await call(request, 'POST', `/api/v1/tickets/${mine}/notes`, {
    body: 'Customer will call back',
    isInternal: true,
  });
  expect(note.status).toBe(200);
  expect(note.body.data).toMatchObject({ body: 'Customer will call back', isInternal: true });
  const notes = (await call(request, 'GET', `/api/v1/tickets/${mine}/notes`)).body.data;
  expect(notes[0].id).toBe(note.body.data.id);

  // The engine itself refuses a move from a stage the ticket is not at.
  const stale = await call(request, 'POST', `/api/v1/tickets/${mine}/transition`, {
    toStageKey: 'inspection',
    expectedFromStageKey: 'handover',
  });
  expect(stale.status).toBe(409);

  expect((await call(request, 'POST', `/api/v1/tickets/${mine}/records/nonsense`, {})).status).toBe(404);
  const empty = await call(request, 'POST', `/api/v1/tickets/${mine}/records/inspection`, {});
  expect(empty.status).toBe(422);

  // Another business's ticket stays out of reach for writes too.
  const foreign = await call(request, 'POST', `/api/v1/tickets/${theirs}/notes`, {
    body: 'x',
    isInternal: true,
  });
  expect(foreign.status).toBe(404);
});
