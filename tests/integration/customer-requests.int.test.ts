import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { runTool } from '@/server/services/assistant';
import { LogChannel } from '@/server/services/notifications';
import { getTrackingUrl } from '@/server/services/qr';
import {
  getView,
  listCallbacks,
  listOpenCallbacks,
  markCallbackDone,
  requestCallback,
  sendMessage,
} from '@/server/services/tracking';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';

/** M38: call-back alerts to the shop, and customer messages to staff. */
let businessId: string;
let admin: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  await rawSql(sql`update businesses
    set branding = jsonb_set(branding, '{contact}', '{"email": "shop@example.com"}'::jsonb)
    where id = ${businessId}`);
});

afterEach(() => {
  vi.restoreAllMocks();
});

async function ticketLink() {
  const { id } = await makeTicket(businessId);
  const token = (await getTrackingUrl(admin.actor, id))!.split('/t/')[1]!;
  return { id, token };
}

describe('customer messages', () => {
  it('a message reaches staff, shows on the tracking page, and can be marked answered', async () => {
    const { id, token } = await ticketLink();
    await sendMessage(token, { message: 'Please also check the left headlight.' });

    const queue = await listOpenCallbacks(admin.actor);
    const row = queue.find((r) => r.ticketId === id)!;
    expect(row).toMatchObject({ kind: 'message', note: 'Please also check the left headlight.' });
    expect((await listCallbacks(admin.actor, id)).map((r) => r.kind)).toEqual(['message']);

    let view = await getView(token);
    expect(view!.ticket!.customerMessages).toEqual([
      expect.objectContaining({ body: 'Please also check the left headlight.', answered: false }),
    ]);
    // A message is not a call-back request: the customer can still ask for a call.
    expect(view!.ticket!.callbackRequested).toBe(false);

    await markCallbackDone(admin.actor, row.id);
    view = await getView(token);
    expect(view!.ticket!.customerMessages[0]!.answered).toBe(true);
  });

  it('refuses an empty message and a dead link', async () => {
    const { token } = await ticketLink();
    await expect(sendMessage(token, { message: '   ' })).rejects.toThrow();
    await expect(sendMessage('nonsense', { message: 'Hi' })).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
  });

  it('the assistant can pass a message on', async () => {
    const { id, token } = await ticketLink();
    expect(await runTool(token, 'leave_message', { message: 'I will collect on Friday.' })).toEqual({
      sent: true,
    });
    const [row] = await listCallbacks(admin.actor, id);
    expect(row).toMatchObject({ kind: 'message', note: 'Through the assistant: I will collect on Friday.' });
  });
});

describe('alerts to the shop', () => {
  it('emails the company contact address for a call-back request', async () => {
    const { token } = await ticketLink();
    const send = vi.spyOn(LogChannel, 'send');
    await requestCallback(token, { preferredTime: 'after 5 pm', note: 'About the price' });
    const alert = send.mock.calls.map((c) => c[0]).find((m) => m.to === 'shop@example.com');
    expect(alert?.subject).toMatch(/asked for a call back/);
    expect(alert?.text).toContain('after 5 pm');
    expect(alert?.text).toContain('About the price');
    expect(alert?.text).toMatch(/\/tickets\/[0-9a-f-]{36}/);
  });

  it('emails a customer message, with its text escaped in the HTML', async () => {
    const { token } = await ticketLink();
    const send = vi.spyOn(LogChannel, 'send');
    await sendMessage(token, { message: '<b>Is it ready?</b>' });
    const alert = send.mock.calls.map((c) => c[0]).find((m) => m.to === 'shop@example.com');
    expect(alert?.subject).toMatch(/New message from/);
    expect(alert?.html).toContain('&lt;b&gt;Is it ready?&lt;/b&gt;');
    expect(alert?.html).not.toContain('<b>Is it ready?</b>');
  });

  it('sends nothing when the company has no contact email', async () => {
    const other = await makeBusiness();
    const owner = await makeUser(other, 'admin');
    const { id } = await makeTicket(other);
    const token = (await getTrackingUrl(owner.actor, id))!.split('/t/')[1]!;
    const send = vi.spyOn(LogChannel, 'send');
    await sendMessage(token, { message: 'Hello' });
    expect(send).not.toHaveBeenCalled();
  });
});
