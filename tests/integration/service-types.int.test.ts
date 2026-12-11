import { describe, expect, it } from 'vitest';
import { listAllFields } from '@/server/services/fields';
import {
  addServiceType,
  archiveServiceType,
  listServiceTypeSettings,
  listTypesForCompany,
  restoreServiceType,
} from '@/server/services/tenancy';
import { createTicket, listServiceTypes } from '@/server/services/tickets';
import { makeBusiness, makeUser, rawSql, sql } from '../fixtures';
import { makeTicket } from '../fixtures/data';
import { move } from '../fixtures/records';

const count = async (table: string, where: string, id: string) =>
  (
    await rawSql<{ n: number }>(
      sql`select count(*)::int as n from ${sql.identifier(table)} where ${sql.raw(where)} = ${id}`,
    )
  )[0]!.n;

async function setup() {
  const businessId = await makeBusiness();
  const admin = await makeUser(businessId, 'admin');
  const reception = await makeUser(businessId, 'reception');
  const [preset] = await rawSql<{ id: string }>(
    sql`select id from label_presets where business_id = ${businessId} limit 1`,
  );
  return { businessId, admin, reception, presetId: preset!.id };
}

describe('adding a service type', () => {
  it('gets the default steps, is offered at intake and gets a unique key', async () => {
    const { admin, reception, presetId } = await setup();
    const input = { name: 'Bike repair', itemIdentifierLabel: 'Frame number', labelPresetId: presetId };
    const first = await addServiceType(admin.actor, input);
    const second = await addServiceType(admin.actor, input);

    expect(await count('workflow_stages', 'service_type_id', first.id)).toBe(8);
    expect(await count('workflow_transitions', 'service_type_id', first.id)).toBe(16);
    const keys = (await listServiceTypeSettings(admin.actor)).map((t) => t.name);
    expect(keys.filter((name) => name === 'Bike repair')).toHaveLength(2);
    const stored = await rawSql<{ key: string }>(
      sql`select key from service_types where id in (${first.id}, ${second.id}) order by key`,
    );
    expect(stored.map((r) => r.key)).toEqual(['bike_repair', 'bike_repair_2']);
    expect((await listServiceTypes(reception.actor)).map((t) => t.id)).toContain(first.id);
  });

  it('can start from a business type and copies its fields (M19)', async () => {
    const { admin, presetId } = await setup();
    const vehicles = (await listTypesForCompany(admin.actor)).find((t) => t.serviceName === 'Car service')!;
    const created = await addServiceType(admin.actor, {
      name: 'Truck service',
      itemIdentifierLabel: 'Plate number',
      labelPresetId: presetId,
      fromBusinessType: vehicles.id,
    });
    const fields = (await listAllFields(admin.actor)).filter((f) => f.serviceTypeId === created.id);
    expect(fields.map((f) => f.label)).toEqual(['Odometer (km)', 'Fuel level', 'Keys handed over']);
  });

  it('is for admins, and only with this business’s label size', async () => {
    const { admin, reception, presetId } = await setup();
    const input = { name: 'Bike repair', itemIdentifierLabel: 'Frame', labelPresetId: presetId };
    await expect(addServiceType(reception.actor, input)).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
    const other = await setup();
    await expect(
      addServiceType(admin.actor, { ...input, labelPresetId: other.presetId }),
    ).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
  });
});

describe('archiving a service type', () => {
  it('stops new tickets but lets open ones carry on', async () => {
    const { businessId, admin, reception, presetId } = await setup();
    const manager = await makeUser(businessId, 'manager');
    const technician = await makeUser(businessId, 'technician');
    const ticket = await makeTicket(businessId, { technicianId: technician.userId });
    const types = await listServiceTypeSettings(admin.actor);
    const electronics = types.find((t) => t.id === ticket.serviceTypeId)!;

    await archiveServiceType(admin.actor, electronics.id);
    expect((await listServiceTypes(reception.actor)).map((t) => t.id)).not.toContain(electronics.id);
    await expect(
      createTicket(reception.actor, {
        phone: '0501110000',
        fullName: 'Pat Doe',
        email: 'customer@example.com',
        serviceTypeId: electronics.id,
        items: [{ itemType: 'Laptop', problem: 'Dead' }],
      }),
    ).rejects.toMatchObject({ code: 'QZ_SERVICE_TYPE' });
    await move(manager.actor, ticket.id, 'intake', 'inspection');

    await restoreServiceType(admin.actor, electronics.id);
    expect((await listServiceTypes(reception.actor)).map((t) => t.id)).toContain(electronics.id);
    expect(presetId).toBeTruthy();
  });

  it('keeps at least one type active, and stays inside the business', async () => {
    const { admin } = await setup();
    const [first, second] = await listServiceTypeSettings(admin.actor);
    await archiveServiceType(admin.actor, first!.id);
    await expect(archiveServiceType(admin.actor, second!.id)).rejects.toMatchObject({
      code: 'QZ_LAST_SERVICE_TYPE',
    });
    const other = await setup();
    await expect(archiveServiceType(other.admin.actor, second!.id)).rejects.toMatchObject({
      code: 'QZ_NOT_FOUND',
    });
  });
});
