import { beforeAll, describe, expect, it } from 'vitest';
import { correctRecord, createEstimate, listRecords, recordInspection } from '@/server/services/records';
import { getSettings, updateSettings } from '@/server/services/tenancy';
import { makeBusiness, makeUser, dbError, rawSql, sql, type TestUser } from '../fixtures';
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

/** A ticket at the estimate step. */
async function atEstimate() {
  const { id } = await makeTicket(businessId, { technicianId: technician.userId });
  await move(admin.actor, id, 'intake', 'inspection');
  await recordInspection(technician.actor, { ticketId: id, findings: 'Board fault' });
  await move(technician.actor, id, 'inspection', 'estimate');
  return id;
}

const lines = [
  { kind: 'part', description: 'Screen', quantity: '1', unitPrice: '100.00' },
  { kind: 'labour', description: 'Fitting', quantity: '2.5', unitPrice: '20' },
];

describe('estimate lines and VAT', () => {
  it('works out line totals, VAT and the total on the server', async () => {
    const ticketId = await atEstimate();
    // Anything the client says about totals is ignored.
    await createEstimate(technician.actor, {
      ticketId,
      currency: 'AED',
      lines,
      amountMinor: 1,
      taxMinor: 1,
    });
    const { estimate } = await listRecords(technician.actor, ticketId);
    // 100.00 + 2.5 x 20.00 = 150.00; VAT 5% = 7.50
    expect(estimate.current).toMatchObject({
      subtotalMinor: 15000,
      taxRateBp: 500,
      taxMinor: 750,
      amountMinor: 15750,
    });
    expect(
      estimate.current?.lines.map((l) => [
        l.position,
        l.kind,
        l.description,
        Number(l.quantity),
        l.unitPriceMinor,
      ]),
    ).toEqual([
      [0, 'part', 'Screen', 1, 10000],
      [1, 'labour', 'Fitting', 2.5, 2000],
    ]);
  });

  it('keeps the old single price working, with no lines and no VAT', async () => {
    const ticketId = await atEstimate();
    await createEstimate(technician.actor, { ticketId, amount: '250', currency: 'AED' });
    const { estimate } = await listRecords(technician.actor, ticketId);
    expect(estimate.current).toMatchObject({
      subtotalMinor: 25000,
      taxRateBp: 0,
      taxMinor: 0,
      amountMinor: 25000,
      lines: [],
    });
  });

  it('copies the rate onto the estimate, so a later change does not alter it', async () => {
    const first = await atEstimate();
    await createEstimate(technician.actor, { ticketId: first, currency: 'AED', lines });
    await updateSettings(admin.actor, { ...(await getSettings(admin.actor)), taxPercent: '10' });
    const second = await atEstimate();
    await createEstimate(technician.actor, { ticketId: second, currency: 'AED', lines });
    try {
      expect((await listRecords(admin.actor, first)).estimate.current).toMatchObject({
        taxRateBp: 500,
        amountMinor: 15750,
      });
      expect((await listRecords(admin.actor, second)).estimate.current).toMatchObject({
        taxRateBp: 1000,
        amountMinor: 16500,
      });
    } finally {
      await updateSettings(admin.actor, { ...(await getSettings(admin.actor)), taxPercent: '5' });
    }
  });

  it('keeps the earlier version and its lines when a price is changed', async () => {
    const ticketId = await atEstimate();
    const first = await createEstimate(technician.actor, { ticketId, currency: 'AED', lines });
    await correctRecord(technician.actor, 'estimates', first.id, {
      currency: 'AED',
      lines: [{ kind: 'part', description: 'Screen', quantity: '1', unitPrice: '80' }],
    });
    const { estimate } = await listRecords(technician.actor, ticketId);
    expect(estimate.current).toMatchObject({ amountMinor: 8400 });
    expect(estimate.current?.lines).toHaveLength(1);
    expect(estimate.previous.map((e) => [e.amountMinor, e.lines.length])).toEqual([[15750, 2]]);
  });

  it('refuses an estimate with nothing priced, or with a bad quantity or price', async () => {
    const ticketId = await atEstimate();
    const refused = (input: Record<string, unknown>) =>
      createEstimate(technician.actor, { ticketId, currency: 'AED', ...input });
    await expect(refused({})).rejects.toMatchObject({ name: 'ZodError' });
    await expect(refused({ lines: [] })).rejects.toMatchObject({ name: 'ZodError' });
    await expect(refused({ lines: [{ ...lines[0], quantity: '0' }] })).rejects.toMatchObject({
      name: 'ZodError',
    });
    await expect(refused({ lines: [{ ...lines[0], unitPrice: '1.999' }] })).rejects.toMatchObject({
      name: 'ZodError',
    });
    await expect(refused({ lines: [{ ...lines[0], description: ' ' }] })).rejects.toMatchObject({
      name: 'ZodError',
    });
  });

  it('is append-only and the database checks that the total adds up', async () => {
    const ticketId = await atEstimate();
    await createEstimate(technician.actor, { ticketId, currency: 'AED', lines });
    expect(
      await dbError(rawSql(sql`update estimate_lines set description = 'x' where ticket_id = ${ticketId}`)),
    ).toMatch(/append-only|not allowed|cannot/i);
    expect(
      await dbError(
        rawSql(sql`insert into estimates (business_id, ticket_id, amount_minor, subtotal_minor, tax_minor, currency)
          values (${businessId}, ${ticketId}, 100, 50, 10, 'AED')`),
      ),
    ).toMatch(/estimates_total_adds_up/);
  });
});
