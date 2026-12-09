import { beforeAll, describe, expect, it } from 'vitest';
import { getLabelData, listPresets, setServiceTypePreset, upsertPreset } from '@/server/services/labels';
import { listServiceTypeSettings, updateServiceType } from '@/server/services/tenancy';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';

let businessId: string;
let admin: TestUser;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
});

const custom = { name: 'Shelf', widthMm: 62, heightMm: 29, qrSizeMm: 22, fields: ['ticket_number'] };

describe('labels', () => {
  it("uses the preset of the ticket's service type", async () => {
    const ticket = await makeTicket(businessId);
    const before = await getLabelData(admin.actor, ticket.id);
    expect(before.preset).toMatchObject({ widthMm: 50, heightMm: 25, qrSizeMm: 20 });
    expect(before.labels).toHaveLength(1);
    expect(before.labels[0]!.tagUrl).toContain('/s/');
    expect(before.labels[0]!.qrSvg).toMatch(/^<svg/);

    const { id } = await upsertPreset(admin.actor, custom);
    await setServiceTypePreset(admin.actor, { serviceTypeId: ticket.serviceTypeId, labelPresetId: id });
    expect((await getLabelData(admin.actor, ticket.id)).preset).toMatchObject(custom);

    await upsertPreset(admin.actor, { ...custom, id, widthMm: 70 });
    expect((await getLabelData(admin.actor, ticket.id)).preset.widthMm).toBe(70);
    const events = await rawSql(
      sql`select 1 from events where aggregate_id = ${id} and type = 'label_preset.updated'`,
    );
    expect(events).toHaveLength(2);
  });

  it('refuses a QR code bigger than the label before the database does', async () => {
    await expect(upsertPreset(admin.actor, { ...custom, qrSizeMm: 30 })).rejects.toMatchObject({
      name: 'ZodError',
    });
  });

  it("does not change another business's preset or service type", async () => {
    const other = await makeUser(await makeBusiness(), 'admin');
    const [preset] = await listPresets(admin.actor);
    await expect(upsertPreset(other.actor, { ...custom, id: preset!.id })).rejects.toMatchObject({
      code: 'QZ_NOT_FOUND',
    });
    const [type] = await listServiceTypeSettings(admin.actor);
    await expect(
      updateServiceType(other.actor, { id: type!.id, name: 'Taken', itemIdentifierLabel: 'x' }),
    ).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
    const [theirs] = await listPresets(other.actor);
    await expect(
      setServiceTypePreset(admin.actor, { serviceTypeId: type!.id, labelPresetId: theirs!.id }),
    ).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
  });

  it('renames a service type and its identifier label', async () => {
    const [type] = await listServiceTypeSettings(admin.actor);
    await updateServiceType(admin.actor, { id: type!.id, name: 'Gadgets', itemIdentifierLabel: 'Tag no.' });
    expect(await listServiceTypeSettings(admin.actor)).toContainEqual({
      ...type!,
      name: 'Gadgets',
      itemIdentifierLabel: 'Tag no.',
    });
  });
});
