import { randomUUID } from 'node:crypto';
import { PDFDocument } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { businessTypes } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { listAllFields } from '@/server/services/fields';
import { getLabelData, listPresets, renderLabelPdf, upsertPreset } from '@/server/services/labels';
import {
  addServiceType,
  copyFieldsToCompanies,
  createBusinessWithAdmin,
  getBusiness,
  listBusinessTypes,
  listTypesForCompany,
  makePlatformContext,
  provisionBusiness,
  saveBusinessType,
  saveBusinessTypeField,
  setBusinessTypeActive,
} from '@/server/services/tenancy';
import { createTicket, listServiceTypes } from '@/server/services/tickets';
import { updateField } from '@/server/services/fields';
import { MM_TO_PT } from '@/shared/labels/geometry';
import { DEFAULT_LABEL_LAYOUT } from '@/shared/schemas/labels';
import { dbError, makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';

/** M19: business types are platform data; a company copies its type once (spec §17, Q92 to Q99). */
const platform = makePlatformContext(randomUUID());
const made: string[] = [];

// Test types are switched off afterwards so they do not crowd the create-company list.
afterAll(async () => {
  for (const id of made) await setBusinessTypeActive(platform, id, false);
});

const words = (item: string) => ({
  item: { one: item, many: `${item}s` },
  technician: { one: 'technician', many: 'technicians' },
  repair: { one: 'repair', many: 'repairs' },
  ticket: { one: 'ticket', many: 'tickets' },
});

async function newType(name = `Bikes ${randomUUID().slice(0, 6)}`) {
  const { id } = await saveBusinessType(platform, {
    name,
    description: 'Bicycle repair',
    itemIdentifierLabel: 'Frame number',
    serviceName: 'Bike service',
    labelWidthMm: 62,
    labelHeightMm: 29,
    vocabulary: words('bike'),
  });
  made.push(id);
  await saveBusinessTypeField(platform, { businessTypeId: id, label: 'Gears', type: 'number' });
  const [row] = await rawSql<{ key: string }>(sql`select key from business_types where id = ${id}`);
  return { id, key: row!.key };
}

async function companyOf(key: string) {
  const slug = `t-${randomUUID().slice(0, 12)}`;
  const { businessId } = await provisionBusiness({ name: `Test ${slug}`, slug, template: key });
  return { businessId, admin: await makeUser(businessId, 'admin') };
}

describe('business type catalog (global, D6)', () => {
  let admin: TestUser;
  beforeAll(async () => {
    admin = await makeUser(await makeBusiness(), 'admin');
  });

  it('staff can read the active types, including the six built-in ones', async () => {
    const names = (await listTypesForCompany(admin.actor)).map((t) => t.serviceName);
    expect(names).toEqual(expect.arrayContaining(['Laptop repair', 'Phone repair', 'Car service']));
  });

  it('the platform list counts fields and companies', async () => {
    const type = await newType();
    await companyOf(type.key);
    const row = (await listBusinessTypes(platform)).find((t) => t.id === type.id);
    expect(row).toMatchObject({ fieldCount: 1, companyCount: 1 });
  });

  it('staff cannot write the catalog, and cannot read the platform audit log', async () => {
    const insert = withActor(admin.actor, (tx) =>
      tx.insert(businessTypes).values({
        key: 'hack',
        name: 'Hack',
        itemIdentifierLabel: 'x',
        serviceKey: 'x',
        serviceName: 'x',
        labelWidthMm: 50,
        labelHeightMm: 25,
      }),
    );
    expect(await dbError(insert)).toMatch(/permission denied/);
    expect(
      await dbError(withActor(admin.actor, (tx) => tx.execute(sql`update business_types set name = 'x'`))),
    ).toMatch(/permission denied/);
    expect(
      await dbError(withActor(admin.actor, (tx) => tx.execute(sql`select * from platform_audit_log`))),
    ).toMatch(/permission denied/);
  });
});

describe('provisioning from a business type', () => {
  it('copies the words, one service type, the label size and the fields (marked from the type)', async () => {
    const { businessId, admin } = await companyOf('vehicles');
    const business = await getBusiness(admin.actor);
    expect(business.settings.vocabulary.item.one).toBe('vehicle');
    const types = await listServiceTypes(admin.actor);
    expect(types.map((t) => t.name)).toEqual(['Car service']);
    const [preset, ...others] = await listPresets(admin.actor);
    expect(others).toEqual([]);
    expect(preset).toMatchObject({ widthMm: 100, heightMm: 75, isDefault: true });
    expect(preset!.layout.showLogo).toBe(true);
    expect(preset!.fields).toEqual(expect.arrayContaining(['business_name', 'business_phone']));
    const fields = await listAllFields(admin.actor);
    expect(fields.map((f) => f.key)).toEqual(['odometer_km', 'fuel_level', 'keys_handed_over']);
    expect(fields.every((f) => f.fromBusinessType && f.serviceTypeId === null)).toBe(true);
    const [row] = await rawSql<{ type: string }>(
      sql`select t.key as type from businesses b join business_types t on t.id = b.business_type_id where b.id = ${businessId}`,
    );
    expect(row?.type).toBe('vehicles');
  });

  it('without a type keeps the two product service types (Q100)', async () => {
    const admin = await makeUser(await makeBusiness(), 'admin');
    expect(await listServiceTypes(admin.actor)).toHaveLength(2);
  });
});

describe('changing a business type', () => {
  it('does not touch companies made earlier; copying adds only missing fields (Q92, Q93)', async () => {
    const type = await newType();
    const { admin } = await companyOf(type.key);
    const [gears] = await listAllFields(admin.actor);
    await updateField(admin.actor, gears!.id, { label: 'Number of gears', options: [] });

    await saveBusinessTypeField(platform, { businessTypeId: type.id, label: 'Lock code', type: 'text' });
    const [fieldRow] = await rawSql<{ id: string }>(
      sql`select id from business_type_fields where business_type_id = ${type.id} and key = 'gears'`,
    );
    await saveBusinessTypeField(platform, {
      id: fieldRow!.id,
      businessTypeId: type.id,
      label: 'Gear count',
      type: 'number',
    });
    await saveBusinessType(platform, {
      id: type.id,
      name: 'Renamed',
      itemIdentifierLabel: 'Frame',
      serviceName: 'Bike service',
      labelWidthMm: 50,
      labelHeightMm: 25,
      vocabulary: words('cycle'),
    });

    expect((await listAllFields(admin.actor)).map((f) => f.label)).toEqual(['Number of gears']);
    expect((await getBusiness(admin.actor)).settings.vocabulary.item.one).toBe('bike');

    const result = await copyFieldsToCompanies(platform, type.id);
    expect(result).toEqual({ companies: 1, added: 1 });
    expect((await listAllFields(admin.actor)).map((f) => f.label)).toEqual(['Number of gears', 'Lock code']);
    expect(await copyFieldsToCompanies(platform, type.id)).toEqual({ companies: 1, added: 0 });

    const audit = await rawSql<{ action: string }>(
      sql`select action from platform_audit_log where entity_id = ${type.id} order by created_at`,
    );
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(['business_type.create', 'business_type.update', 'business_type.copy_fields']),
    );
  });

  it('a switched-off type cannot be chosen for a new company', async () => {
    const type = await newType();
    await setBusinessTypeActive(platform, type.id, false);
    await expect(
      createBusinessWithAdmin(platform, {
        name: 'Nope Ltd',
        businessTypeId: type.id,
        planId: randomUUID(),
        bandId: randomUUID(),
        adminName: 'Nobody',
        adminEmail: `nobody-${randomUUID().slice(0, 8)}@example.test`,
      }),
    ).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
  });

  it('a company admin can add a second service type from a business type', async () => {
    const { admin } = await companyOf('laptops');
    const types = await listTypesForCompany(admin.actor);
    const phones = types.find((t) => t.serviceName === 'Phone repair')!;
    const [preset] = await listPresets(admin.actor);
    await addServiceType(admin.actor, {
      name: 'Phone repair',
      itemIdentifierLabel: 'IMEI',
      labelPresetId: preset!.id,
      fromBusinessType: phones.id,
    });
    const keys = (await listAllFields(admin.actor)).map((f) => f.key);
    // data_backup already exists from the laptop type, so it is not added twice.
    expect(keys.filter((k) => k === 'data_backup')).toHaveLength(1);
    expect(keys).toContain('passcode_given');
  });
});

describe('labels at print time (spec §17 items 6 and 7)', () => {
  let reception: TestUser;
  let admin: TestUser;
  let ticketId: string;

  beforeAll(async () => {
    ({ admin } = await companyOf('laptops'));
    reception = await makeUser(admin.actor.businessId, 'reception');
    const serviceTypeId = (await listServiceTypes(reception.actor))[0]!.id;
    ({ id: ticketId } = await createTicket(reception.actor, {
      phone: '0501234567',
      fullName: 'Asha Menon',
      email: 'customer@example.com',
      serviceTypeId,
      items: [
        { itemType: 'Laptop', brand: 'Dell', identifier: 'SN-1', problem: 'No power' },
        { itemType: 'Charger', identifier: 'SN-2' },
        { itemType: 'Bag' },
      ],
    }));
  });

  it('prints the chosen items, size and copies, in the PDF as well', async () => {
    const data = await getLabelData(reception.actor, ticketId, { size: '62x29', items: '1,3', copies: '2' });
    expect(data.itemCount).toBe(3);
    expect(data.labels.map((l) => l.values.item_index)).toEqual(['Laptop 1 of 3', 'Laptop 3 of 3']);
    expect(data.preset).toMatchObject({ widthMm: 62, heightMm: 29 });
    expect(data.preset.qrSizeMm).toBeLessThanOrEqual(29);

    const { bytes } = await renderLabelPdf(reception.actor, ticketId, {
      size: 'custom',
      widthMm: '40',
      heightMm: '30',
      items: '2',
      copies: '3',
    });
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(3);
    const { width, height } = pdf.getPage(0).getSize();
    expect(width / MM_TO_PT).toBeCloseTo(40, 1);
    expect(height / MM_TO_PT).toBeCloseTo(30, 1);
  });

  it('uses another design when chosen; a nonsense address falls back to the usual label', async () => {
    const { id } = await upsertPreset(admin.actor, {
      name: 'Tiny',
      widthMm: 30,
      heightMm: 20,
      qrSizeMm: 15,
      fields: ['ticket_number'],
      layout: DEFAULT_LABEL_LAYOUT,
    });
    expect((await getLabelData(reception.actor, ticketId, { presetId: id })).preset.name).toBe('Tiny');
    const usual = await getLabelData(reception.actor, ticketId, { size: '9999', items: 'x' });
    expect(usual.preset.widthMm).toBe(50);
    expect(usual.labels).toHaveLength(3);
  });

  it('a design from another business cannot be used', async () => {
    const other = await makeUser(await makeBusiness(), 'admin');
    const [foreign] = await listPresets(other.actor);
    await expect(getLabelData(reception.actor, ticketId, { presetId: foreign!.id })).rejects.toMatchObject({
      code: 'QZ_NOT_FOUND',
    });
  });

  it('draws the QR in the chosen dark colour with the logo square; refuses a light colour', async () => {
    const base = { name: 'Branded', widthMm: 50, heightMm: 50, qrSizeMm: 30, fields: ['ticket_number'] };
    const { id } = await upsertPreset(admin.actor, {
      ...base,
      layout: { ...DEFAULT_LABEL_LAYOUT, qrColor: '#1E3A8A', qrLogo: true },
    });
    const data = await getLabelData(reception.actor, ticketId, { presetId: id });
    expect(data.labels[0]!.qrSvg).toContain('fill="#1e3a8a"');
    await expect(
      upsertPreset(admin.actor, { ...base, layout: { ...DEFAULT_LABEL_LAYOUT, qrColor: '#ffee00' } }),
    ).rejects.toThrow();
  });
});
