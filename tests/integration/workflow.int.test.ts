import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { withActor } from '@/server/db/with-actor';
import { dispatchPending, emit, subscribe } from '@/server/services/events';
import { notify } from '@/server/services/notifications';
import { assignTechnician, getTicket, getTimeline, listTickets } from '@/server/services/tickets';
import { getAvailableTransitions, releaseHold, setHold } from '@/server/services/workflow';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move, record } from '../fixtures/records';

let businessId: string;
let admin: TestUser;
let manager: TestUser;
let reception: TestUser;
let technician: TestUser;
let other: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  manager = await makeUser(businessId, 'manager');
  reception = await makeUser(businessId, 'reception');
  technician = await makeUser(businessId, 'technician');
  other = await makeUser(businessId, 'technician');
});

const assignedTicket = () => makeTicket(businessId, { technicianId: technician.userId });

describe('transition', () => {
  it('refuses a stale screen', async () => {
    const { id } = await assignedTicket();
    await move(admin.actor, id, 'intake', 'inspection');
    await expect(move(admin.actor, id, 'intake', 'inspection')).rejects.toMatchObject({ code: 'QZ_STALE' });
    await expect(
      move(admin.actor, id, 'inspection', 'cancelled', { reason: 'x', expectedVersion: 1 }),
    ).rejects.toMatchObject({ code: 'QZ_STALE' });
  });

  it('does a repeated request once, even when both arrive together', async () => {
    const { id } = await assignedTicket();
    const key = { idempotencyKey: randomUUID() };
    const [a, b] = await Promise.all([
      move(admin.actor, id, 'intake', 'inspection', key),
      move(admin.actor, id, 'intake', 'inspection', key),
    ]);
    expect([a.replayed, b.replayed].sort()).toEqual([false, true]);
    expect(a.historyId).toBe(b.historyId);
    const rows = await rawSql(
      sql`select 1 from ticket_history where ticket_id = ${id} and event = 'stage_changed'`,
    );
    expect(rows).toHaveLength(1);
  });

  it('needs a reason to cancel, and closes the ticket', async () => {
    const { id } = await assignedTicket();
    await expect(move(admin.actor, id, 'intake', 'cancelled')).rejects.toMatchObject({
      code: 'QZ_REASON_REQUIRED',
    });
    const result = await move(admin.actor, id, 'intake', 'cancelled', { reason: 'Customer left' });
    expect(result.ticket).toMatchObject({ stageKey: 'cancelled', resolution: 'cancelled' });
    expect(result.ticket.closedAt).toBeInstanceOf(Date);

    // Closed: only people who may reopen are offered anything.
    expect(await getAvailableTransitions(reception.actor, id)).toEqual([]);
    expect((await getAvailableTransitions(manager.actor, id)).map((t) => t.kind)).toEqual(['reopen']);
    const reopened = await move(manager.actor, id, 'cancelled', 'intake', { reason: 'Came back' });
    expect(reopened.ticket).toMatchObject({ stageKey: 'intake', resolution: null, closedAt: null });
    expect((await getTimeline(admin.actor, id)).map((e) => e.type)).toEqual([
      'created',
      'stage_changed',
      'closed',
      'stage_changed',
      'reopened',
    ]);
  });

  it('lets only the assigned technician move a ticket, within the roles of the row', async () => {
    const { id } = await assignedTicket();
    await move(admin.actor, id, 'intake', 'inspection');
    await record.inspection({ businessId, ticketId: id });
    await expect(move(other.actor, id, 'inspection', 'estimate')).rejects.toMatchObject({
      code: 'QZ_NOT_FOUND',
    });
    // Technicians hold ticket.transition but are not on the cancel row.
    await expect(
      move(technician.actor, id, 'inspection', 'cancelled', { reason: 'x' }),
    ).rejects.toMatchObject({ code: 'QZ_ROLE_NOT_ALLOWED' });
    const offered = await getAvailableTransitions(technician.actor, id);
    expect(offered.map((t) => t.toStageKey)).toEqual(['estimate']);
    await move(technician.actor, id, 'inspection', 'estimate');
  });
});

describe('hold', () => {
  it('is allowed only where the stage allows it, and blocks moves except cancel', async () => {
    const { id } = await assignedTicket();
    const hold = { ticketId: id, reason: 'waiting_parts' };
    await expect(setHold(admin.actor, { ...hold, expectedVersion: 1 })).rejects.toMatchObject({
      code: 'QZ_HOLD_NOT_ALLOWED',
    });
    const inspecting = await move(admin.actor, id, 'intake', 'inspection');
    await record.inspection({ businessId, ticketId: id });
    const held = await setHold(technician.actor, { ...hold, expectedVersion: inspecting.ticket.version });
    expect(held).toMatchObject({ onHold: true, version: inspecting.ticket.version + 1 });

    await expect(move(admin.actor, id, 'inspection', 'estimate')).rejects.toMatchObject({
      code: 'QZ_ON_HOLD',
    });
    const offered = await getAvailableTransitions(admin.actor, id);
    expect(offered.find((t) => t.toStageKey === 'estimate')).toMatchObject({ enabled: false });
    expect(offered.find((t) => t.kind === 'cancel')).toMatchObject({ enabled: true });

    await releaseHold(admin.actor, { ticketId: id, expectedVersion: held.version });
    await move(admin.actor, id, 'inspection', 'estimate');
  });
});

describe('cancelling', () => {
  it('works while a ticket is on hold, and clears the hold', async () => {
    const { id } = await assignedTicket();
    const inspecting = await move(admin.actor, id, 'intake', 'inspection');
    await setHold(admin.actor, {
      ticketId: id,
      reason: 'waiting_customer',
      expectedVersion: inspecting.ticket.version,
    });
    const result = await move(admin.actor, id, 'inspection', 'cancelled', { reason: 'No reply' });
    expect(result.ticket).toMatchObject({ stageKey: 'cancelled', onHold: false });
  });
});

describe('assignment', () => {
  it('is for people who may assign, to a technician, and shows the ticket to them', async () => {
    const { id } = await makeTicket(businessId);
    const input = { ticketId: id, technicianId: other.userId, expectedVersion: 1 };
    await expect(assignTechnician(reception.actor, input)).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
    await expect(
      assignTechnician(admin.actor, { ...input, technicianId: reception.userId }),
    ).rejects.toMatchObject({ code: 'QZ_NOT_TECHNICIAN' });
    await assignTechnician(manager.actor, input);
    expect((await listTickets(other.actor)).map((t) => t.id)).toContain(id);
    expect((await getTicket(manager.actor, id)).version).toBe(2);
    await expect(assignTechnician(manager.actor, { ...input, technicianId: null })).rejects.toMatchObject({
      code: 'QZ_STALE',
    });
    await assignTechnician(manager.actor, { ticketId: id, technicianId: null, expectedVersion: 2 });
    expect((await getTimeline(manager.actor, id)).map((e) => e.type)).toEqual([
      'created',
      'assigned',
      'unassigned',
    ]);
  });
});

describe('events', () => {
  it('delivers a stage change after commit', async () => {
    const { id } = await assignedTicket();
    await move(admin.actor, id, 'intake', 'inspection');
    const rows = await rawSql<{ delivered: boolean }>(sql`
      select dispatched_at is not null as delivered from events
      where aggregate_id = ${id} and type = 'ticket.stage_changed'`);
    expect(rows).toEqual([{ delivered: true }]);
  });

  it('keeps an event whose handler fails, with a cleaned error', async () => {
    const aggregateId = randomUUID();
    const type = `test.${aggregateId}`;
    const unsubscribe = subscribe(type, async () => {
      throw new Error('could not reach +971501234567');
    });
    await withActor(admin.actor, (tx) => emit(tx, admin.actor, type, 'test', aggregateId, {}));
    await dispatchPending();
    unsubscribe();
    const [row] = await rawSql<{ dispatched_at: Date | null; attempts: number; last_error: string }>(
      sql`select dispatched_at, attempts, last_error from events where aggregate_id = ${aggregateId}`,
    );
    expect(row).toMatchObject({ dispatched_at: null, attempts: 1 });
    expect(row!.last_error).toContain('could not reach');
    expect(row!.last_error).not.toContain('501234567');
  });
});

describe('notifications', () => {
  it('only logs, without personal data', async () => {
    const { customerId } = await makeTicket(businessId);
    const result = await notify(reception.actor, {
      channel: 'sms',
      customerId,
      templateKey: 'ready',
      vars: { phone: '+971501234567', note: 'call +971501234567' },
    });
    expect(result).toEqual({ status: 'logged', provider: 'stub' });
    const rows = await rawSql(sql`select payload_redacted from notification_log
      where recipient_customer_id = ${customerId}`);
    expect(rows).toHaveLength(1);
    expect(JSON.stringify(rows)).not.toContain('501234567');
  });
});
