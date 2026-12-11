import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { handleEvent, LogChannel, sendTrackingLink } from '@/server/services/notifications';
import { listPlans, startSubscription } from '@/server/services/billing';
import { createEstimate, recordInspection } from '@/server/services/records';
import { makePlatformContext } from '@/server/services/tenancy';
import { createTicket, listServiceTypes } from '@/server/services/tickets';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move } from '../fixtures/records';

let businessId: string;
let admin: TestUser;
let technician: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  technician = await makeUser(businessId, 'technician');
});

const logFor = (ticketId: string) =>
  rawSql<{ template_key: string; status: string; provider: string; payload_redacted: unknown }>(
    sql`select template_key, status, provider, payload_redacted from notification_log
      where ticket_id = ${ticketId} order by created_at`,
  );

/** A ticket whose customer has an email address. */
async function ticketWithEmail(email: string | null = 'mona@example.com') {
  const ticket = await makeTicket(businessId, { technicianId: technician.userId });
  await rawSql(sql`update customers set email = ${email} where id = ${ticket.customerId}`);
  return ticket;
}

describe('customer emails from events', () => {
  it('sends the four emails at the right moments, once each, and never stores the address', async () => {
    const ticket = await ticketWithEmail();
    const id = ticket.id;
    await handleEvent({ id: randomUUID(), type: 'ticket.created', aggregateId: id, payload: {} });

    await move(admin.actor, id, 'intake', 'inspection');
    await recordInspection(technician.actor, { ticketId: id, findings: 'Board fault' });
    await move(technician.actor, id, 'inspection', 'estimate');
    await createEstimate(technician.actor, {
      ticketId: id,
      currency: 'AED',
      lines: [{ kind: 'part', description: 'Screen', quantity: '1', unitPrice: '100' }],
    });
    await move(technician.actor, id, 'estimate', 'approval');

    const log = await logFor(id);
    expect(log.map((row) => row.template_key)).toEqual([
      'ticket_created',
      'stage_changed',
      'stage_changed',
      'estimate_ready',
    ]);
    // No SMTP in tests: the log channel records that a message was due.
    expect(log.every((row) => row.status === 'logged' && row.provider === 'log')).toBe(true);
    expect(JSON.stringify(log)).not.toContain('mona@example.com');
  });

  it('sends nothing when the customer has no email', async () => {
    const ticket = await ticketWithEmail(null);
    await handleEvent({ id: randomUUID(), type: 'ticket.created', aggregateId: ticket.id, payload: {} });
    await move(admin.actor, ticket.id, 'intake', 'inspection');
    expect(await logFor(ticket.id)).toEqual([]);
  });

  it('sends nothing for an email the business switched off, and the others still go', async () => {
    const other = await makeBusiness();
    const manager = await makeUser(other, 'manager');
    const tech = await makeUser(other, 'technician');
    const ticket = await makeTicket(other, { technicianId: tech.userId });
    await rawSql(sql`update customers set email = 'x@example.com' where id = ${ticket.customerId}`);
    await rawSql(sql`update businesses set settings = '{"notifications":{"ticketCreated":false}}'::jsonb
      where id = ${other}`);

    await handleEvent({ id: randomUUID(), type: 'ticket.created', aggregateId: ticket.id, payload: {} });
    await move(manager.actor, ticket.id, 'intake', 'inspection');
    expect((await logFor(ticket.id)).map((row) => row.template_key)).toEqual(['stage_changed']);
  });

  it('a repeated event sends one email', async () => {
    const ticket = await ticketWithEmail();
    const event = { id: randomUUID(), type: 'ticket.created', aggregateId: ticket.id, payload: {} };
    await handleEvent(event);
    await handleEvent(event);
    expect(await logFor(ticket.id)).toHaveLength(1);
  });

  it('sends the "received" email when the ticket is created, not with the next change', async () => {
    const reception = await makeUser(businessId, 'reception');
    const [type] = await listServiceTypes(reception.actor);
    const { id } = await createTicket(reception.actor, {
      phone: `05${Math.floor(Math.random() * 1e8)}`.padEnd(10, '1'),
      fullName: 'Rahul Test',
      email: 'rahul@example.com',
      serviceTypeId: type!.id,
      items: [{ itemType: 'Phone', problem: 'Cracked screen' }],
    });
    expect((await logFor(id)).map((row) => row.template_key)).toEqual(['ticket_created']);
  });

  it('tells the customer about each step once, even when a failed test sends the ticket back', async () => {
    const ticket = await ticketWithEmail();
    const step = (to: string) =>
      handleEvent({
        id: randomUUID(),
        type: 'ticket.stage_changed',
        aggregateId: ticket.id,
        payload: { to },
      });
    await step('repair');
    await step('testing');
    await step('repair');
    await step('testing');
    const log = await logFor(ticket.id);
    expect(log.map((row) => (row.payload_redacted as { stage?: string }).stage)).toEqual([
      'repair',
      'testing',
    ]);
  });

  it('puts the estimate total in the "estimate ready" email', async () => {
    const ticket = await ticketWithEmail();
    const id = ticket.id;
    await move(admin.actor, id, 'intake', 'inspection');
    await recordInspection(technician.actor, { ticketId: id, findings: 'Board fault' });
    await move(technician.actor, id, 'inspection', 'estimate');
    await createEstimate(technician.actor, {
      ticketId: id,
      currency: 'AED',
      lines: [{ kind: 'part', description: 'Screen', quantity: '1', unitPrice: '400' }],
    });
    const send = vi.spyOn(LogChannel, 'send');
    try {
      await move(technician.actor, id, 'estimate', 'approval');
      const message = send.mock.calls.at(-1)?.[0];
      expect(message?.subject).toMatch(/estimate is ready/);
      // 400 plus the business's tax, whatever its rate: the total is in both versions.
      expect(message?.text).toMatch(/Estimate total: AED\s?4\d\d\.\d\d/);
      expect(message?.html).toContain('Estimate total');
    } finally {
      send.mockRestore();
    }
    expect((await logFor(id)).at(-1)?.template_key).toBe('estimate_ready');
  });

  it('a Standard company emails both the call and the chat links, with the phone switch off (M36, Q150)', async () => {
    const standard = (await listPlans()).find((p) => p.key === 'standard')!;
    const company = await makeBusiness();
    const owner = await makeUser(company, 'admin');
    await startSubscription(makePlatformContext(randomUUID()), company, {
      planId: standard.id,
      bandId: standard.bands[0]!.id,
      trialDays: 0,
    });
    const tech = await makeUser(company, 'technician');
    const ticket = await makeTicket(company, { technicianId: tech.userId });
    await rawSql(sql`update customers set email = 'sam@example.com' where id = ${ticket.customerId}`);
    const send = vi.spyOn(LogChannel, 'send');
    try {
      await move(owner.actor, ticket.id, 'intake', 'inspection');
      const message = send.mock.calls.at(-1)?.[0];
      expect(message?.text).toMatch(/\/t\/[^\s]+\/call/);
      expect(message?.text).toMatch(/\/t\/[^\s]+\/chat/);
    } finally {
      send.mockRestore();
    }
  });

  it('ignores a ticket that does not exist', async () => {
    await expect(
      handleEvent({ id: randomUUID(), type: 'ticket.created', aggregateId: randomUUID(), payload: {} }),
    ).resolves.toBeUndefined();
  });
});

describe('staff email the tracking link', () => {
  it('sends it and logs it; refuses without an email address', async () => {
    const ticket = await ticketWithEmail();
    expect(await sendTrackingLink(admin.actor, ticket.id)).toBe('logged');
    expect((await logFor(ticket.id)).map((row) => row.template_key)).toEqual(['tracking_link']);

    const none = await ticketWithEmail(null);
    await expect(sendTrackingLink(admin.actor, none.id)).rejects.toMatchObject({ code: 'QZ_NO_EMAIL' });
  });
});
