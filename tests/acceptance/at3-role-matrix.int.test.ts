import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { auditLog, customers, notes, tickets } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { dbError, makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { fillTables, initialStage, makeTicket, uploadPhoto, userClient } from '../fixtures/data';

/** AT3 (database part): a technician sees only what belongs to assigned tickets. */
let businessId: string;
let technician: TestUser;
let reception: TestUser;
let mine: Awaited<ReturnType<typeof makeTicket>>;
let other: Awaited<ReturnType<typeof makeTicket>>;

beforeAll(async () => {
  businessId = await makeBusiness();
  technician = await makeUser(businessId, 'technician');
  reception = await makeUser(businessId, 'reception');
  mine = await makeTicket(businessId, { technicianId: technician.userId });
  other = await fillTables(businessId, reception);
});

describe('AT3: technician scope in the database', () => {
  it('sees only assigned tickets', async () => {
    const rows = await withActor(technician.actor, (tx) => tx.select({ id: tickets.id }).from(tickets));
    expect(rows).toEqual([{ id: mine.id }]);
  });

  it('sees only the customers of assigned tickets', async () => {
    const rows = await withActor(technician.actor, (tx) => tx.select({ id: customers.id }).from(customers));
    expect(rows).toEqual([{ id: mine.customerId }]);
  });

  it('cannot read or write notes of another ticket', async () => {
    expect(await withActor(technician.actor, (tx) => tx.select().from(notes))).toEqual([]);
    const message = await dbError(
      withActor(technician.actor, (tx) =>
        tx.insert(notes).values({ businessId, ticketId: other.id, body: 'x', authorType: 'staff' }),
      ),
    );
    expect(message).toMatch(/row-level security/);
  });

  it('can add a note to an assigned ticket', async () => {
    const [row] = await withActor(technician.actor, (tx) =>
      tx
        .insert(notes)
        .values({ businessId, ticketId: mine.id, body: 'mine', authorType: 'staff' })
        .returning(),
    );
    expect(row?.body).toBe('mine');
  });

  it('downloads photos of assigned tickets only', async () => {
    const own = `${businessId}/${mine.id}/${randomUUID()}.jpg`;
    const foreign = `${businessId}/${other.id}/${randomUUID()}.jpg`;
    await uploadPhoto(own);
    await uploadPhoto(foreign);
    const bucket = (await userClient(technician)).storage.from('ticket-photos');
    expect((await bucket.download(own)).error).toBeNull();
    expect((await bucket.download(foreign)).error).not.toBeNull();
  });

  it('cannot read the audit log', async () => {
    expect(await withActor(technician.actor, (tx) => tx.select().from(auditLog))).toEqual([]);
  });

  it('cannot create tickets or customers', async () => {
    const message = await dbError(
      withActor(technician.actor, (tx) =>
        tx.insert(customers).values({ businessId, fullName: 'x', phoneE164: '+971500000001' }),
      ),
    );
    expect(message).toMatch(/row-level security/);
  });
});

describe('AT3: reception in the database', () => {
  it('creates a customer and a ticket and gets them back (INSERT … RETURNING under RLS)', async () => {
    const { serviceTypeId, stageId } = await initialStage(businessId);
    const created = await withActor(reception.actor, async (tx) => {
      const [customer] = await tx
        .insert(customers)
        .values({ businessId, fullName: 'New', phoneE164: '+971500000002' })
        .returning();
      const [{ seq } = { seq: 0 }] = [...(await tx.execute(sql`select app.next_ticket_seq() + 1000 as seq`))];
      const [ticket] = await tx
        .insert(tickets)
        .values({
          businessId,
          seq: Number(seq),
          ticketNumber: `R-${String(seq)}`,
          customerId: customer!.id,
          serviceTypeId,
          stageId,
          itemType: 'Phone',
          problemDescription: 'screen',
        })
        .returning();
      return ticket;
    });
    expect(created?.itemType).toBe('Phone');
  });

  it('cannot edit configuration', async () => {
    const updated = await withActor(reception.actor, async (tx) => [
      ...(await tx.execute(sql`update service_types set name = 'x' returning 1`)),
    ]);
    expect(updated).toEqual([]);
    const [row] = await rawSql<{ n: number }>(
      sql`select count(*)::int as n from service_types where business_id = ${businessId} and name = 'x'`,
    );
    expect(row?.n).toBe(0);
  });
});
