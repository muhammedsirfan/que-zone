import { beforeAll, describe, expect, it } from 'vitest';
import { getTagUrl } from '@/server/services/qr';
import { listRecords, recordHandover, scanHandoverItem, setHandoverCheck } from '@/server/services/records';
import { addItem, getTicket } from '@/server/services/tickets';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move, record } from '../fixtures/records';

let businessId: string;
let admin: TestUser;
let reception: TestUser;
let technician: TestUser;
let stranger: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  reception = await makeUser(businessId, 'reception');
  technician = await makeUser(businessId, 'technician');
  stranger = await makeUser(await makeBusiness(), 'admin');
});

const collected = { collectedByName: 'Sam Customer', collectedAt: '2026-03-06T13:00' };
const tokenOf = async (ticketId: string) => (await getTagUrl(admin.actor, ticketId))!.split('/s/')[1]!;
const checkRows = async (ticketId: string) =>
  (
    await rawSql<{ n: number }>(
      sql`select count(*)::int as n from handover_item_checks where ticket_id = ${ticketId}`,
    )
  )[0]!.n;

/** A ticket at Handover with two items. */
async function atHandover() {
  const { id } = await makeTicket(businessId, { technicianId: technician.userId });
  const ref = { businessId, ticketId: id };
  await move(admin.actor, id, 'intake', 'inspection');
  await record.inspection(ref);
  await move(admin.actor, id, 'inspection', 'estimate');
  const estimate = await record.estimate(ref);
  await move(admin.actor, id, 'estimate', 'approval');
  await record.approval(ref, estimate, 'approved');
  await move(admin.actor, id, 'approval', 'repair');
  await record.repair(ref);
  await move(admin.actor, id, 'repair', 'testing');
  await record.test(ref, 'passed');
  await move(admin.actor, id, 'testing', 'handover');
  return id;
}
async function withTwoItems() {
  const { id } = await makeTicket(businessId, { technicianId: technician.userId });
  const { version } = await getTicket(admin.actor, id);
  await addItem(admin.actor, {
    ticketId: id,
    expectedVersion: version,
    item: { itemType: 'Charger' },
  });
  await move(admin.actor, id, 'intake', 'inspection');
  const ref = { businessId, ticketId: id };
  await record.inspection(ref);
  await move(admin.actor, id, 'inspection', 'estimate');
  const estimate = await record.estimate(ref);
  await move(admin.actor, id, 'estimate', 'approval');
  await record.approval(ref, estimate, 'approved');
  await move(admin.actor, id, 'approval', 'repair');
  await record.repair(ref);
  await move(admin.actor, id, 'repair', 'testing');
  await record.test(ref, 'passed');
  await move(admin.actor, id, 'testing', 'handover');
  return id;
}

describe('handover item checklist', () => {
  it('will not close until every item is ticked, and then closes', async () => {
    const ticketId = await withTwoItems();
    const { handoverItems } = await listRecords(reception.actor, ticketId);
    expect(handoverItems.map((i) => i.checked)).toEqual([false, false]);

    await expect(recordHandover(reception.actor, { ticketId, ...collected })).rejects.toMatchObject({
      code: 'QZ_GUARD_FAILED',
    });
    await setHandoverCheck(reception.actor, { ticketId, itemId: handoverItems[0]!.id, checked: true });
    await expect(recordHandover(reception.actor, { ticketId, ...collected })).rejects.toMatchObject({
      code: 'QZ_GUARD_FAILED',
    });
    await setHandoverCheck(reception.actor, { ticketId, itemId: handoverItems[1]!.id, checked: true });
    await recordHandover(reception.actor, { ticketId, ...collected });

    const [row] = await rawSql<{ closed: boolean }>(
      sql`select closed_at is not null as closed from tickets where id = ${ticketId}`,
    );
    expect(row?.closed).toBe(true);
  });

  it('unticking is a new row, and an unticked item blocks the close again', async () => {
    const ticketId = await atHandover();
    const [item] = (await listRecords(reception.actor, ticketId)).handoverItems;
    await setHandoverCheck(reception.actor, { ticketId, itemId: item!.id, checked: true });
    await setHandoverCheck(reception.actor, { ticketId, itemId: item!.id, checked: false });
    expect(await checkRows(ticketId)).toBe(2);
    expect((await listRecords(reception.actor, ticketId)).handoverItems[0]).toMatchObject({
      checked: false,
      method: null,
    });
    await expect(recordHandover(reception.actor, { ticketId, ...collected })).rejects.toMatchObject({
      code: 'QZ_GUARD_FAILED',
    });
  });

  it('a scan ticks the next unticked item, then says everything is ticked', async () => {
    const ticketId = await withTwoItems();
    const token = await tokenOf(ticketId);
    const { handoverItems } = await listRecords(reception.actor, ticketId);
    expect(await scanHandoverItem(reception.actor, { ticketId, token })).toEqual({
      itemId: handoverItems[0]!.id,
    });
    expect(await scanHandoverItem(reception.actor, { ticketId, token })).toEqual({
      itemId: handoverItems[1]!.id,
    });
    expect(await scanHandoverItem(reception.actor, { ticketId, token })).toEqual({ itemId: null });
    const after = (await listRecords(reception.actor, ticketId)).handoverItems;
    expect(after.map((i) => [i.checked, i.method])).toEqual([
      [true, 'scan'],
      [true, 'scan'],
    ]);
    expect(await checkRows(ticketId)).toBe(2);
  });

  it("refuses another ticket's sticker and ticks nothing", async () => {
    const ticketId = await atHandover();
    const other = await atHandover();
    await expect(
      scanHandoverItem(reception.actor, { ticketId, token: await tokenOf(other) }),
    ).rejects.toMatchObject({ code: 'QZ_WRONG_TICKET_SCAN' });
    await expect(
      scanHandoverItem(reception.actor, { ticketId, token: 'not-a-sticker' }),
    ).rejects.toMatchObject({ code: 'QZ_WRONG_TICKET_SCAN' });
    expect(await checkRows(ticketId)).toBe(0);
  });

  it('only works at the Handover step, and only for people who may record a handover', async () => {
    const early = await makeTicket(businessId);
    const [item] = (await listRecords(admin.actor, early.id)).handoverItems;
    await expect(
      setHandoverCheck(admin.actor, { ticketId: early.id, itemId: item!.id, checked: true }),
    ).rejects.toMatchObject({ code: 'QZ_WRONG_STEP' });

    const ticketId = await atHandover();
    const [mine] = (await listRecords(admin.actor, ticketId)).handoverItems;
    await expect(
      setHandoverCheck(technician.actor, { ticketId, itemId: mine!.id, checked: true }),
    ).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
    // Someone from another business sees nothing of this ticket.
    await expect(
      setHandoverCheck(stranger.actor, { ticketId, itemId: mine!.id, checked: true }),
    ).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
    expect(await checkRows(ticketId)).toBe(0);
  });

  it('refuses an item of another ticket', async () => {
    const ticketId = await atHandover();
    const other = await atHandover();
    const [foreign] = (await listRecords(admin.actor, other)).handoverItems;
    await expect(
      setHandoverCheck(reception.actor, { ticketId, itemId: foreign!.id, checked: true }),
    ).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
  });
});
