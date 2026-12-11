import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { getBell, markSeen, recordFromEvent, unreadCount } from '@/server/services/alerts';
import { getTrackingUrl } from '@/server/services/qr';
import { createEstimate, recordApproval, recordInspection } from '@/server/services/records';
import { decide, requestCallback, sendMessage } from '@/server/services/tracking';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move } from '../fixtures/records';

/** Q160: the staff bell. */
let businessId: string;
let admin: TestUser;
let reception: TestUser;
let technician: TestUser;
let otherTechnician: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  reception = await makeUser(businessId, 'reception');
  technician = await makeUser(businessId, 'technician');
  otherTechnician = await makeUser(businessId, 'technician');
});

const lines = [{ kind: 'part', description: 'Screen', quantity: '1', unitPrice: '100.00' }];

/** A ticket waiting at Approval, assigned to `technician`, with its customer link. */
async function atApproval() {
  const { id } = await makeTicket(businessId, { technicianId: technician.userId });
  await move(admin.actor, id, 'intake', 'inspection');
  await recordInspection(technician.actor, { ticketId: id, findings: 'Board fault' });
  await move(technician.actor, id, 'inspection', 'estimate');
  const estimate = await createEstimate(technician.actor, { ticketId: id, currency: 'AED', lines });
  await move(technician.actor, id, 'estimate', 'approval');
  const token = (await getTrackingUrl(admin.actor, id))!.split('/t/')[1]!;
  return { id, token, estimateId: estimate.id };
}

const kindsFor = async (user: TestUser, ticketId: string) =>
  (await getBell(user.actor)).alerts.filter((a) => a.ticketId === ticketId).map((a) => a.kind);

describe('the staff bell', () => {
  it('shows a customer approval as new, and it is no longer new once the bell is opened', async () => {
    await markSeen(admin.actor);
    const { id, token, estimateId } = await atApproval();
    await decide(token, { estimateId, decision: 'approved', name: 'Mona' });

    const bell = await getBell(admin.actor);
    const alert = bell.alerts.find((a) => a.ticketId === id)!;
    expect(alert).toMatchObject({ kind: 'estimate_approved', isNew: true });
    expect(alert.ticketNumber).toMatch(/\S/);
    expect(alert.customerName).toMatch(/\S/);
    expect(bell.unread).toBeGreaterThanOrEqual(1);

    await markSeen(admin.actor);
    expect(await unreadCount(admin.actor)).toBe(0);
    expect((await getBell(admin.actor)).alerts.find((a) => a.ticketId === id)!.isNew).toBe(false);
    // Seen is per person: reception has not opened the bell.
    expect((await getBell(reception.actor)).alerts.find((a) => a.ticketId === id)!.isNew).toBe(true);
  });

  it('shows a decline, a call-back request and a message', async () => {
    const { id, token, estimateId } = await atApproval();
    await decide(token, { estimateId, decision: 'rejected', name: 'Mona' });
    await requestCallback(token, { preferredTime: 'after 5 pm' });
    await sendMessage(token, { message: 'Is it ready?' });
    expect((await kindsFor(admin, id)).sort()).toEqual(['callback', 'estimate_rejected', 'message']);
  });

  it('adds nothing when staff record the decision themselves', async () => {
    const { id, estimateId } = await atApproval();
    await recordApproval(admin.actor, {
      ticketId: id,
      estimateId,
      decision: 'approved',
      decidedByName: 'Mona',
      decidedAt: '2026-03-05T10:00',
    });
    expect(await kindsFor(admin, id)).toEqual([]);
  });

  it('a technician sees alerts only on tickets assigned to them', async () => {
    const { id, token } = await atApproval();
    await sendMessage(token, { message: 'Hello' });
    expect(await kindsFor(technician, id)).toEqual(['message']);
    expect(await kindsFor(otherTechnician, id)).toEqual([]);
  });

  it('one event makes one alert, even when it is delivered twice', async () => {
    const { id } = await makeTicket(businessId);
    const event = { id: randomUUID(), type: 'customer.message', aggregateId: id, businessId };
    await recordFromEvent(event);
    await recordFromEvent(event);
    const rows = await rawSql<{ n: number }>(
      sql`select count(*)::int as n from staff_alerts where event_id = ${event.id}`,
    );
    expect(rows[0]!.n).toBe(1);
  });

  it('another business sees none of it', async () => {
    const other = await makeBusiness();
    const stranger = await makeUser(other, 'admin');
    const { token, estimateId } = await atApproval();
    await decide(token, { estimateId, decision: 'approved', name: 'Mona' });
    expect((await getBell(stranger.actor)).alerts).toEqual([]);
    expect(await unreadCount(stranger.actor)).toBe(0);
  });
});
