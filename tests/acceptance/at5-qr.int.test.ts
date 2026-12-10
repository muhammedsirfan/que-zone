import { beforeAll, describe, expect, it } from 'vitest';
import { createField } from '@/server/services/fields';
import { getLabelData } from '@/server/services/labels';
import { addNote } from '@/server/services/notes';
import {
  getPublicStatus,
  getTagUrl,
  getTrackingUrl,
  regenerateTag,
  regenerateTracking,
  resolveScan,
  resolveToken,
  revokeTag,
  revokeTracking,
} from '@/server/services/qr';
import { recordInspection } from '@/server/services/records';
import { setHold } from '@/server/services/workflow';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move } from '../fixtures/records';

/**
 * AT5: a tag opens the right ticket, can be switched off, and shows a customer nothing internal. The QR
 * holds the staff address `/s/`; the customer's link `/t/` carries a different token (PLAN Q77, Q88).
 */
let businessId: string;
let reception: TestUser;
let manager: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  reception = await makeUser(businessId, 'reception');
  manager = await makeUser(businessId, 'manager');
});

const tokenOf = (url: string | null) => url!.split(/\/[st]\//)[1]!;
/** The customer's link token. */
const tagOf = async (ticketId: string) => tokenOf(await getTrackingUrl(reception.actor, ticketId));

const MARKERS = ['MARK-NOTE', 'MARK-HOLD', 'MARK-FINDINGS', 'MARK-SERIAL', 'MARK-PROBLEM', 'MARK-CUSTOMER'];

/** A ticket full of things a customer must not see. */
async function secretiveTicket() {
  const technician = await makeUser(businessId, 'technician');
  const ticket = await makeTicket(businessId, { technicianId: technician.userId });
  await rawSql(sql`update tickets set item_brand = 'Acme', item_model = 'Book 5',
    item_identifier = 'MARK-SERIAL', problem_description = 'MARK-PROBLEM', expected_date = '2026-12-20'
    where id = ${ticket.id}`);
  await rawSql(sql`update customers set full_name = 'MARK-CUSTOMER' where id = ${ticket.customerId}`);
  await move(manager.actor, ticket.id, 'intake', 'inspection');
  await recordInspection(manager.actor, { ticketId: ticket.id, findings: 'MARK-FINDINGS' });
  await addNote(manager.actor, { ticketId: ticket.id, body: 'MARK-NOTE' });
  const [row] = await rawSql<{ version: number }>(sql`select version from tickets where id = ${ticket.id}`);
  await setHold(manager.actor, {
    ticketId: ticket.id,
    reason: 'waiting_parts',
    note: 'MARK-HOLD',
    expectedVersion: row!.version,
  });
  return ticket;
}

describe('AT5: QR tags', () => {
  it('the sticker opens the ticket for staff, the link opens it for the customer, and neither works as the other', async () => {
    const ticket = await makeTicket(businessId);
    const sticker = await getTagUrl(reception.actor, ticket.id);
    const link = await getTrackingUrl(reception.actor, ticket.id);
    expect(sticker).toMatch(/^https?:\/\/[^/]+\/s\/[A-Za-z0-9_-]{39}$/);
    expect(link).toMatch(/^https?:\/\/[^/]+\/t\/[A-Za-z0-9_-]{39}$/);
    expect(await resolveScan(reception.actor, tokenOf(sticker))).toEqual({ ticketId: ticket.id });
    expect(await resolveToken(tokenOf(link))).toEqual({ ticketId: ticket.id, businessId });
    expect(await resolveToken(tokenOf(sticker))).toBeNull();
    expect(await getPublicStatus(tokenOf(sticker))).toBeNull();
    expect(await resolveScan(reception.actor, tokenOf(link))).toBeNull();
  });

  it('a revoked sticker is refused by the label, and the link keeps working', async () => {
    const ticket = await makeTicket(businessId);
    await revokeTag(reception.actor, ticket.id);
    expect(await getTagUrl(reception.actor, ticket.id)).toBeNull();
    await expect(getLabelData(reception.actor, ticket.id)).rejects.toMatchObject({ code: 'QZ_TAG_REVOKED' });
    expect(await getTrackingUrl(reception.actor, ticket.id)).not.toBeNull();
    await regenerateTag(reception.actor, ticket.id);
    expect(await getTagUrl(reception.actor, ticket.id)).not.toBeNull();
  });

  it('stops working when revoked, and a new tag replaces it', async () => {
    const ticket = await makeTicket(businessId);
    const first = await tagOf(ticket.id);

    await revokeTracking(reception.actor, ticket.id);
    expect(await resolveToken(first)).toBeNull();
    expect(await getPublicStatus(first)).toBeNull();
    expect(await getTrackingUrl(reception.actor, ticket.id)).toBeNull();

    await regenerateTracking(reception.actor, ticket.id);
    const second = await tagOf(ticket.id);
    expect(second).not.toBe(first);
    expect(await resolveToken(first)).toBeNull();
    expect(await resolveToken(second)).toEqual({ ticketId: ticket.id, businessId });

    await regenerateTracking(reception.actor, ticket.id);
    expect(await resolveToken(second)).toBeNull();

    const events = await rawSql<{ type: string }>(
      sql`select type from events where aggregate_id = ${ticket.id} and type like 'tracking.%' order by type`,
    );
    expect(events.map((e) => e.type)).toEqual([
      'tracking.regenerated',
      'tracking.regenerated',
      'tracking.revoked',
    ]);
  });

  it('answers nothing for a made-up token or a deleted ticket', async () => {
    const ticket = await makeTicket(businessId);
    const token = await tagOf(ticket.id);
    expect(await resolveToken('nonsense')).toBeNull();
    expect(await resolveToken(`a${'A'.repeat(38)}`)).toBeNull();
    await rawSql(sql`update tickets set deleted_at = now() where id = ${ticket.id}`);
    expect(await resolveToken(token)).toBeNull();
  });
});

describe('AT5: what the customer sees', () => {
  it('holds only the listed facts', async () => {
    const token = await tagOf((await secretiveTicket()).id);
    const status = await getPublicStatus(token);

    expect(Object.keys(status!).sort()).toEqual(['business', 'ticket', 'vocabulary']);
    expect(Object.keys(status!.business).sort()).toEqual(
      ['address', 'color', 'email', 'logoUrl', 'name', 'phone', 'website'].sort(),
    );
    expect(Object.keys(status!.ticket!).sort()).toEqual(
      [
        'closed',
        'expectedDate',
        'fields',
        'holdReasonPublic',
        'itemSummary',
        'onHold',
        'resolutionPublic',
        'stagePublicLabel',
        'ticketNumber',
      ].sort(),
    );
    expect(status!.ticket).toMatchObject({
      itemSummary: 'Laptop Acme Book 5',
      onHold: true,
      holdReasonPublic: STRINGS.publicStatus.holdReasons.waiting_parts,
      expectedDate: '2026-12-20',
      closed: false,
      resolutionPublic: null,
      fields: [],
    });
    const text = JSON.stringify(status);
    for (const marker of MARKERS) expect(text).not.toContain(marker);
    expect(text).not.toContain('+9715');
  });

  it('leaves out what the business has switched off', async () => {
    const other = await makeBusiness();
    const staff = await makeUser(other, 'reception');
    const ticket = await makeTicket(other);
    const token = tokenOf(await getTrackingUrl(staff.actor, ticket.id));
    await rawSql(sql`update businesses set
      settings = '{"statusPage":{"showItemSummary":false,"showExpectedDate":false}}'::jsonb where id = ${other}`);
    await rawSql(sql`update tickets set expected_date = '2026-12-20' where id = ${ticket.id}`);
    expect((await getPublicStatus(token))!.ticket).toMatchObject({ itemSummary: null, expectedDate: null });

    await rawSql(sql`update businesses set feature_flags = '{"customerStatusPage":false}'::jsonb
      where id = ${other}`);
    const status = await getPublicStatus(token);
    expect(status!.ticket).toBeNull();
    expect(status!.business.name).toMatch(/^Test /);
  });
});

describe('AT5: custom fields on the status page', () => {
  it('shows only the fields marked public, with their label and value', async () => {
    const biz = await makeBusiness();
    const admin = await makeUser(biz, 'admin');
    const ticket = await makeTicket(biz);
    const open = await createField(admin.actor, {
      label: 'Fuel level',
      type: 'select',
      options: ['Half', 'Full'],
      isPublic: true,
      serviceTypeId: ticket.serviceTypeId,
    });
    const hidden = await createField(admin.actor, {
      label: 'Keys handed over',
      type: 'boolean',
      serviceTypeId: ticket.serviceTypeId,
    });
    const archived = await createField(admin.actor, {
      label: 'Old public',
      type: 'text',
      isPublic: true,
      serviceTypeId: ticket.serviceTypeId,
    });
    await rawSql(
      sql`update tickets set custom_fields = ${JSON.stringify({
        [open.key]: 'Half',
        [hidden.key]: true,
        [archived.key]: 'MARK-OLD',
      })}::jsonb where id = ${ticket.id}`,
    );
    await rawSql(sql`update custom_field_definitions set is_active = false where id = ${archived.id}`);

    const token = tokenOf(await getTrackingUrl(admin.actor, ticket.id));
    const status = await getPublicStatus(token);
    expect(status!.ticket!.fields).toEqual([{ label: 'Fuel level', value: 'Half' }]);
    const text = JSON.stringify(status);
    expect(text).not.toContain('Keys handed over');
    expect(text).not.toContain('MARK-OLD');
  });
});
