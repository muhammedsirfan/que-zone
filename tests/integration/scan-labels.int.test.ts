import { PDFDocument } from 'pdf-lib';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  getDesignerSample,
  getLabelData,
  listPresets,
  renderLabelPdf,
  setDefaultPreset,
  upsertPreset,
} from '@/server/services/labels';
import { getTagUrl, resolveScan, revokeTag } from '@/server/services/qr';
import { createTicket, listServiceTypes } from '@/server/services/tickets';
import { MM_TO_PT } from '@/shared/labels/geometry';
import { DEFAULT_LABEL_LAYOUT } from '@/shared/schemas/labels';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';

/** M16: the QR is for staff (`/s/`), every item gets a label, labels have a layout and a PDF. */
let businessId: string;
let admin: TestUser;
let reception: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  reception = await makeUser(businessId, 'reception');
});

const tokenOf = async (actor: TestUser, ticketId: string) =>
  (await getTagUrl(actor.actor, ticketId))!.split('/s/')[1]!;

async function twoItemTicket() {
  const serviceTypeId = (await listServiceTypes(reception.actor))[0]!.id;
  const { id } = await createTicket(reception.actor, {
    phone: `05${Math.floor(Math.random() * 1e8)}`.padEnd(10, '1'),
    fullName: 'Asha Menon',
    email: 'customer@example.com',
    serviceTypeId,
    items: [
      { itemType: 'Laptop', brand: 'Dell', model: 'XPS 13', identifier: 'SN-ONE', problem: 'No power' },
      { itemType: 'Charger', identifier: 'SN-TWO' },
    ],
  });
  return id;
}

describe('staff scan', () => {
  it('puts the staff address in the QR and opens the ticket for staff of the business', async () => {
    const ticket = await makeTicket(businessId);
    const url = await getTagUrl(reception.actor, ticket.id);
    expect(url).toMatch(/\/s\/[A-Za-z0-9_-]{39}$/);
    expect(await resolveScan(reception.actor, url!.split('/s/')[1]!)).toEqual({ ticketId: ticket.id });
  });

  it("answers null for another business's sticker, as for a switched-off or made-up one", async () => {
    const ticket = await makeTicket(businessId);
    const token = await tokenOf(reception, ticket.id);
    const stranger = await makeUser(await makeBusiness(), 'admin');
    expect(await resolveScan(stranger.actor, token)).toBeNull();
    expect(await resolveScan(reception.actor, 'nonsense')).toBeNull();
    expect(
      await resolveScan(reception.actor, `${token.slice(0, 38)}${token.endsWith('A') ? 'B' : 'A'}`),
    ).toBeNull();

    await revokeTag(reception.actor, ticket.id);
    expect(await resolveScan(reception.actor, token)).toBeNull();
  });

  it('answers null to a technician for a ticket that is not theirs', async () => {
    const technician = await makeUser(businessId, 'technician');
    const theirs = await makeTicket(businessId, { technicianId: technician.userId });
    const other = await makeTicket(businessId);
    expect(await resolveScan(technician.actor, await tokenOf(admin, theirs.id))).toEqual({
      ticketId: theirs.id,
    });
    expect(await resolveScan(technician.actor, await tokenOf(admin, other.id))).toBeNull();
  });
});

describe('labels per item', () => {
  it('makes one label per item with "Item n of N", its own summary and identifier', async () => {
    const id = await twoItemTicket();
    const { labels } = await getLabelData(reception.actor, id);
    expect(labels).toHaveLength(2);
    expect(labels.map((l) => l.values.item_index)).toEqual(['Item 1 of 2', 'Item 2 of 2']);
    expect(labels.map((l) => l.values.item_summary)).toEqual(['Laptop Dell XPS 13', 'Charger']);
    expect(labels.map((l) => l.values.item_identifier)).toEqual(['SN-ONE', 'SN-TWO']);
    expect(labels[0]!.tagUrl).toBe(labels[1]!.tagUrl);
  });

  it("uses the business's own word for item", async () => {
    const other = await makeBusiness();
    const staff = await makeUser(other, 'reception');
    await rawSql(sql`update businesses set settings = '{"vocabulary":{"item":{"one":"vehicle","many":"vehicles"}}}'::jsonb
      where id = ${other}`);
    const ticket = await makeTicket(other);
    const { labels } = await getLabelData(staff.actor, ticket.id);
    expect(labels[0]!.values.item_index).toBe('Vehicle 1 of 1');
  });

  it('prints the PDF at the exact size, one page per item and copy', async () => {
    const id = await twoItemTicket();
    const { preset } = await getLabelData(reception.actor, id);
    const result = await renderLabelPdf(reception.actor, id, { copies: 2 });
    expect(result.kind).toBe('pdf');
    expect(result.fileName).toMatch(/-labels\.pdf$/);
    const doc = await PDFDocument.load(result.bytes);
    expect(doc.getPageCount()).toBe(4);
    const width = (preset.widthMm + 2 * preset.layout.bleedMm) * MM_TO_PT;
    expect(doc.getPage(0).getWidth()).toBeCloseTo(width, 3);
  });

  it('refuses a PDF for a switched-off tag, and for someone who may not print', async () => {
    const ticket = await makeTicket(businessId);
    const stranger = await makeUser(await makeBusiness(), 'admin');
    await expect(renderLabelPdf(stranger.actor, ticket.id)).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
    await revokeTag(reception.actor, ticket.id);
    await expect(renderLabelPdf(reception.actor, ticket.id)).rejects.toMatchObject({
      code: 'QZ_TAG_REVOKED',
    });
  });
});

describe('label designer', () => {
  const base = {
    name: 'Big',
    widthMm: 100,
    heightMm: 75,
    qrSizeMm: 40,
    fields: ['ticket_number', 'item_index'],
  };

  it('saves a layout and reads old rows as the defaults', async () => {
    const layout = {
      ...DEFAULT_LABEL_LAYOUT,
      qrPosition: 'top',
      border: 'thick',
      bleedMm: 2,
      showLogo: true,
    };
    const { id } = await upsertPreset(admin.actor, { ...base, layout });
    expect((await listPresets(admin.actor)).find((p) => p.id === id)!.layout).toEqual(layout);

    await rawSql(sql`update label_presets set layout = '{}'::jsonb where id = ${id}`);
    expect((await listPresets(admin.actor)).find((p) => p.id === id)!.layout).toEqual(DEFAULT_LABEL_LAYOUT);
  });

  it('keeps exactly one default label', async () => {
    const { id } = await upsertPreset(admin.actor, base);
    await setDefaultPreset(admin.actor, id);
    let defaults = (await listPresets(admin.actor)).filter((p) => p.isDefault);
    expect(defaults.map((p) => p.id)).toEqual([id]);

    const { id: next } = await upsertPreset(admin.actor, { ...base, name: 'Next' });
    await setDefaultPreset(admin.actor, next);
    defaults = (await listPresets(admin.actor)).filter((p) => p.isDefault);
    expect(defaults.map((p) => p.id)).toEqual([next]);
  });

  it('lets only label managers change the default or see the designer sample', async () => {
    const [preset] = await listPresets(admin.actor);
    await expect(setDefaultPreset(reception.actor, preset!.id)).rejects.toMatchObject({
      code: 'QZ_FORBIDDEN',
    });
    await expect(getDesignerSample(reception.actor)).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
    const stranger = await makeUser(await makeBusiness(), 'admin');
    await expect(setDefaultPreset(stranger.actor, preset!.id)).rejects.toMatchObject({
      code: 'QZ_NOT_FOUND',
    });
    const sample = await getDesignerSample(admin.actor);
    expect(sample.qrUrl).toMatch(/\/s\/x+$/);
    expect(sample.values.item_index).toBe('Item 1 of 2');
  });
});
