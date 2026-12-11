import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { addNote } from '@/server/services/notes';
import { completeTicket } from '@/server/services/workflow';
import { getTrackingUrl } from '@/server/services/qr';
import { LogChannel } from '@/server/services/notifications';
import { correctRecord, createEstimate, recordApproval, recordInspection } from '@/server/services/records';
import {
  decide,
  getView,
  listCallbacks,
  markCallbackDone,
  requestCallback,
} from '@/server/services/tracking';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move, record } from '../fixtures/records';

let businessId: string;
let admin: TestUser;
let reception: TestUser;
let technician: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  reception = await makeUser(businessId, 'reception');
  technician = await makeUser(businessId, 'technician');
});

const lines = [
  { kind: 'part', description: 'Screen', quantity: '1', unitPrice: '100.00' },
  { kind: 'labour', description: 'Fitting', quantity: '2.5', unitPrice: '20' },
];

/** A ticket waiting at Approval, with its customer link. */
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

describe('tracking view', () => {
  it('shows public notes, the timeline and the estimate, and never an internal note', async () => {
    const { id, token } = await atApproval();
    await addNote(admin.actor, { ticketId: id, body: 'SECRET-INTERNAL', isInternal: true });
    await addNote(admin.actor, { ticketId: id, body: 'Your part has arrived.', isInternal: false });

    const view = (await getView(token))!;
    expect(view.ticket!.notes.map((n) => n.body)).toEqual(['Your part has arrived.']);
    expect(view.ticket!.timeline.length).toBeGreaterThanOrEqual(4);
    expect(view.ticket!.estimate).toMatchObject({ canDecide: true, decision: null });
    expect(view.ticket!.estimate!.lines.map((l) => l.description)).toEqual(['Screen', 'Fitting']);
    expect(JSON.stringify(view)).not.toContain('SECRET-INTERNAL');
    // M37 (Q151): the work reports are part of the customer's view, for the assistant.
    expect(view.ticket!.workReports).toEqual([
      expect.objectContaining({ kind: 'inspection', text: 'Board fault' }),
    ]);
  });

  it('answers nothing for a sticker token or nonsense', async () => {
    expect(await getView('nonsense')).toBeNull();
  });
});

describe('the customer decides', () => {
  it('approving saves the decision and moves the ticket, as the customer', async () => {
    const { id, token, estimateId } = await atApproval();
    await decide(token, { estimateId, decision: 'approved', name: 'Mona Customer' });

    const [ticket] = await rawSql<{ stage: string }>(
      sql`select s.key as stage from tickets t join workflow_stages s on s.id = t.stage_id where t.id = ${id}`,
    );
    expect(ticket!.stage).toBe('repair');
    const [approval] = await rawSql<{ channel: string; decided_by_name: string; created_by: string | null }>(
      sql`select channel, decided_by_name, created_by from approvals where ticket_id = ${id}`,
    );
    expect(approval).toEqual({
      channel: 'tracking_link',
      decided_by_name: 'Mona Customer',
      created_by: null,
    });
    const [history] = await rawSql<{ actor_type: string }>(
      sql`select actor_type from ticket_history where ticket_id = ${id} and event = 'stage_changed'
        order by occurred_at desc limit 1`,
    );
    expect(history!.actor_type).toBe('customer');
    const [audit] = await rawSql<{ actor_type: string; actor_user_id: string | null }>(
      sql`select actor_type, actor_user_id from audit_log where entity_id = ${id} and action = 'ticket.transition'
        order by occurred_at desc limit 1`,
    );
    expect(audit).toEqual({ actor_type: 'customer', actor_user_id: null });

    const view = (await getView(token))!;
    expect(view.ticket!.estimate).toMatchObject({ decision: 'approved', canDecide: false });
  });

  it('declining returns the item unrepaired', async () => {
    const { id, token, estimateId } = await atApproval();
    await decide(token, { estimateId, decision: 'rejected', name: 'Mona' });
    const [row] = await rawSql<{ stage: string; resolution: string }>(
      sql`select s.key as stage, t.resolution from tickets t join workflow_stages s on s.id = t.stage_id
        where t.id = ${id}`,
    );
    expect(row).toEqual({ stage: 'handover', resolution: 'returned_unrepaired' });
  });

  it('a finished job no longer says it is waiting to be collected', async () => {
    const { id, token, estimateId } = await atApproval();
    await decide(token, { estimateId, decision: 'rejected', name: 'Mona' });
    expect((await getView(token))!.ticket!.stagePublicLabel).toBe('Ready for collection');
    await record.handover({ businessId, ticketId: id });
    await completeTicket(reception.actor, { ticketId: id });
    const ticket = (await getView(token))!.ticket!;
    expect(ticket.closed).toBe(true);
    expect(ticket.stagePublicLabel).toBe('Finished and collected');
  });

  it('a second decision is refused, and a name is required', async () => {
    const { token, estimateId } = await atApproval();
    await expect(decide(token, { estimateId, decision: 'approved', name: ' ' })).rejects.toThrow();
    await decide(token, { estimateId, decision: 'approved', name: 'Mona' });
    await expect(decide(token, { estimateId, decision: 'approved', name: 'Mona' })).rejects.toMatchObject({
      code: 'QZ_WRONG_STEP',
    });
  });

  it('an estimate that was replaced is refused', async () => {
    const { id, token, estimateId } = await atApproval();
    await correctRecord(technician.actor, 'estimates', estimateId, { currency: 'AED', lines });
    await expect(decide(token, { estimateId, decision: 'approved', name: 'Mona' })).rejects.toMatchObject({
      code: 'QZ_ESTIMATE_OUTDATED',
    });
    const [row] = await rawSql<{ n: number }>(
      sql`select count(*)::int as n from approvals where ticket_id = ${id}`,
    );
    expect(row!.n).toBe(0);
  });

  it('is refused when the ticket is not waiting for approval', async () => {
    const { id } = await makeTicket(businessId, { technicianId: technician.userId });
    const token = (await getTrackingUrl(admin.actor, id))!.split('/t/')[1]!;
    await expect(
      decide(token, { estimateId: crypto.randomUUID(), decision: 'approved', name: 'Mona' }),
    ).rejects.toMatchObject({ code: 'QZ_WRONG_STEP' });
    expect((await getView(token))!.ticket!.estimate).toBeNull();
  });

  it('is refused with a revoked or made-up link', async () => {
    await expect(
      decide('nonsense', { estimateId: crypto.randomUUID(), decision: 'approved', name: 'Mona' }),
    ).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
  });
});

describe('the shop hears about the decision (Q159)', () => {
  beforeAll(async () => {
    await rawSql(sql`update businesses
      set branding = jsonb_set(branding, '{contact}', '{"email": "shop@example.com"}'::jsonb)
      where id = ${businessId}`);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const shopMail = (send: { mock: { calls: { to: string; subject: string; text: string }[][] } }) =>
    send.mock.calls.map((c) => c[0]!).find((m) => m.to === 'shop@example.com');

  it('emails the shop when the customer approves on the status page', async () => {
    const { token, estimateId } = await atApproval();
    const send = vi.spyOn(LogChannel, 'send');
    await decide(token, { estimateId, decision: 'approved', name: 'Mona' });
    const alert = shopMail(send);
    expect(alert?.subject).toMatch(/approved the estimate/);
    expect(alert?.text).toContain('AED');
    expect(alert?.text).toMatch(/\/tickets\/[0-9a-f-]{36}/);
  });

  it('emails the shop when the customer declines', async () => {
    const { token, estimateId } = await atApproval();
    const send = vi.spyOn(LogChannel, 'send');
    await decide(token, { estimateId, decision: 'rejected', name: 'Mona' });
    expect(shopMail(send)?.subject).toMatch(/declined the estimate/);
  });

  it('sends no shop email when staff record the decision themselves', async () => {
    const { id, estimateId } = await atApproval();
    const send = vi.spyOn(LogChannel, 'send');
    await recordApproval(admin.actor, {
      ticketId: id,
      estimateId,
      decision: 'approved',
      decidedByName: 'Mona',
      decidedAt: '2026-03-05T10:00',
    });
    expect(shopMail(send)).toBeUndefined();
  });
});

describe('callback requests', () => {
  it('records one open request, which staff see and mark done', async () => {
    const { id, token } = await atApproval();
    await requestCallback(token, { preferredTime: 'After 5pm', note: 'About the price' });
    await requestCallback(token, { note: 'again' });

    const rows = await listCallbacks(reception.actor, id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ source: 'tracking', preferredTime: 'After 5pm', status: 'open' });
    expect((await getView(token))!.ticket!.callbackRequested).toBe(true);

    await markCallbackDone(reception.actor, rows[0]!.id);
    expect((await listCallbacks(reception.actor, id))[0]!.status).toBe('done');
    expect((await getView(token))!.ticket!.callbackRequested).toBe(false);
    await expect(markCallbackDone(reception.actor, rows[0]!.id)).rejects.toMatchObject({
      code: 'QZ_NOT_FOUND',
    });
  });

  it('is not visible to another business', async () => {
    const { id, token } = await atApproval();
    await requestCallback(token, {});
    const otherBusiness = await makeBusiness();
    const stranger = await makeUser(otherBusiness, 'admin');
    expect(await listCallbacks(stranger.actor, id)).toEqual([]);
  });
});
