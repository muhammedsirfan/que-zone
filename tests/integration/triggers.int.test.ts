import { beforeAll, describe, expect, it } from 'vitest';
import { approvals, estimates, tickets } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { withActor } from '@/server/db/with-actor';
import { dbError, makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { fillTables, initialStage, makeCustomer, makeTicket } from '../fixtures/data';

/** Rules enforced by the database itself, even against the privileged role. */
let businessId: string;
let admin: TestUser;
let ticket: Awaited<ReturnType<typeof makeTicket>>;

const APPEND_ONLY = [
  'notes',
  'ticket_history',
  'audit_log',
  'inspections',
  'estimates',
  'approvals',
  'repair_entries',
  'test_results',
  'handovers',
];

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  ticket = await fillTables(businessId, admin);
});

const stageByKey = async (serviceTypeId: string, key: string) => {
  const [row] = await rawSql<{ id: string }>(
    sql`select id from workflow_stages where service_type_id = ${serviceTypeId} and key = ${key}`,
  );
  return row!.id;
};

describe('append-only tables', () => {
  it.each(APPEND_ONLY)('%s rejects update and delete', async (table) => {
    const where = sql`where business_id = ${businessId}`;
    const t = sql.identifier(table);
    expect(await dbError(rawSql(sql`update ${t} set business_id = business_id ${where}`))).toMatch(
      /QZ_APPEND_ONLY/,
    );
    expect(await dbError(rawSql(sql`delete from ${t} ${where}`))).toMatch(/QZ_APPEND_ONLY/);
  });

  it('events allow only the dispatch columns to change', async () => {
    await rawSql(
      sql`update events set dispatched_at = now(), attempts = 1 where business_id = ${businessId}`,
    );
    expect(
      await dbError(rawSql(sql`update events set type = 'x' where business_id = ${businessId}`)),
    ).toMatch(/QZ_APPEND_ONLY/);
    expect(await dbError(rawSql(sql`delete from events where business_id = ${businessId}`))).toMatch(
      /QZ_APPEND_ONLY/,
    );
  });
});

describe('only the workflow engine moves a ticket', () => {
  it('rejects a stage, hold or closing change without the engine flag', async () => {
    const next = await stageByKey(ticket.serviceTypeId, 'inspection');
    for (const change of [sql`stage_id = ${next}`, sql`on_hold = true`, sql`closed_at = now()`]) {
      expect(await dbError(rawSql(sql`update tickets set ${change} where id = ${ticket.id}`))).toMatch(
        /QZ_ENGINE_ONLY/,
      );
    }
  });

  it('allows it with the flag, inside the same transaction only', async () => {
    const moved = await makeTicket(businessId);
    const next = await stageByKey(moved.serviceTypeId, 'inspection');
    await withSystem(async (tx) => {
      await tx.execute(sql`select set_config('qz.engine', 'on', true)`);
      await tx.execute(sql`update tickets set stage_id = ${next} where id = ${moved.id}`);
    });
    expect(
      await dbError(rawSql(sql`update tickets set stage_id = ${moved.stageId} where id = ${moved.id}`)),
    ).toMatch(/QZ_ENGINE_ONLY/);
  });

  it('refuses to create a ticket outside the initial stage or already held', async () => {
    const { serviceTypeId, stageId } = await initialStage(businessId);
    const repair = await stageByKey(serviceTypeId, 'repair');
    const customerId = await makeCustomer(businessId);
    const insert = (values: Partial<typeof tickets.$inferInsert>) =>
      withSystem((tx) =>
        tx.insert(tickets).values({
          businessId,
          seq: 5000,
          ticketNumber: 'X-1',
          customerId,
          serviceTypeId,
          stageId,
          itemType: 'x',
          problemDescription: 'x',
          ...values,
        }),
      );
    expect(await dbError(insert({ stageId: repair }))).toMatch(/QZ_ENGINE_ONLY/);
    expect(await dbError(insert({ onHold: true }))).toMatch(/QZ_ENGINE_ONLY/);
  });

  it('keeps service type and number fixed', async () => {
    expect(
      await dbError(rawSql(sql`update tickets set ticket_number = 'Z-1' where id = ${ticket.id}`)),
    ).toMatch(/QZ_IMMUTABLE/);
  });
});

describe('references cannot leave the business, service type or ticket', () => {
  it('refuses a customer or technician of another business', async () => {
    const elsewhere = await makeBusiness();
    const outsider = await makeUser(elsewhere, 'technician');
    const foreignCustomer = await makeCustomer(elsewhere);
    expect(
      await dbError(
        rawSql(sql`update tickets set assigned_technician_id = ${outsider.userId} where id = ${ticket.id}`),
      ),
    ).toMatch(/tickets_technician_same_business/);
    expect(
      await dbError(rawSql(sql`update tickets set customer_id = ${foreignCustomer} where id = ${ticket.id}`)),
    ).toMatch(/tickets_customer_same_business/);
  });

  it('refuses a stage of another service type, even from the engine', async () => {
    const car = await initialStage(businessId, 'car');
    expect(
      await dbError(
        withSystem(async (tx) => {
          await tx.execute(sql`select set_config('qz.engine', 'on', true)`);
          await tx.execute(sql`update tickets set stage_id = ${car.stageId} where id = ${ticket.id}`);
        }),
      ),
    ).toMatch(/tickets_stage_same_type/);
  });

  it('refuses an approval for the estimate of another ticket', async () => {
    const second = await makeTicket(businessId);
    const [estimate] = await withSystem((tx) =>
      tx
        .insert(estimates)
        .values({ businessId, ticketId: second.id, amountMinor: 1, subtotalMinor: 1, currency: 'AED' })
        .returning(),
    );
    expect(
      await dbError(
        withSystem((tx) =>
          tx.insert(approvals).values({
            businessId,
            ticketId: ticket.id,
            estimateId: estimate!.id,
            decision: 'approved',
            decidedByName: 'C',
            decidedAt: new Date(),
          }),
        ),
      ),
    ).toMatch(/approvals_estimate_same_ticket/);
  });
});

describe('ticket numbers', () => {
  it('are unique under concurrency and counted per business', async () => {
    const first = await makeUser(await makeBusiness(), 'reception');
    const second = await makeUser(await makeBusiness(), 'reception');
    const next = (user: TestUser) =>
      withActor(user.actor, async (tx) =>
        Number([...(await tx.execute(sql`select app.next_ticket_seq() as n`))][0]!.n),
      );
    const numbers = await Promise.all(Array.from({ length: 20 }, () => next(first)));
    expect(numbers.sort((x, y) => x - y)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
    expect(await next(second)).toBe(1);
  });
});

describe('rate limit counter', () => {
  it('allows up to the maximum per window', async () => {
    const key = `test:${crypto.randomUUID()}`;
    const hit = async () =>
      (await rawSql<{ ok: boolean }>(sql`select app.rate_limit_hit(${key}, 3, 60) as ok`))[0]!.ok;
    expect([await hit(), await hit(), await hit(), await hit()]).toEqual([true, true, true, false]);
    await rawSql(
      sql`update rate_limit_buckets set window_start = now() - interval '2 minutes' where key = ${key}`,
    );
    expect(await hit()).toBe(true);
  });

  it('is not callable by signed-in users', async () => {
    expect(
      await dbError(withActor(admin.actor, (tx) => tx.execute(sql`select app.rate_limit_hit('k', 1, 1)`))),
    ).toMatch(/permission denied/);
  });
});
