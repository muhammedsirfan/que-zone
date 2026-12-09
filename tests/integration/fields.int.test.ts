import { beforeAll, describe, expect, it } from 'vitest';
import { ForbiddenError, NotFoundError } from '@/server/lib/errors';
import { archiveField, createField, listFields, restoreField, updateField } from '@/server/services/fields';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';

let businessId: string;
let admin: TestUser;
let reception: TestUser;
let typeId: string;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  reception = await makeUser(businessId, 'reception');
  typeId = (
    await rawSql<{ id: string }>(sql`select id from service_types where business_id = ${businessId} limit 1`)
  )[0]!.id;
});

describe('custom field definitions', () => {
  it('gives two fields with the same label different keys', async () => {
    const one = await createField(admin.actor, { label: 'Odometer', type: 'number', serviceTypeId: typeId });
    const two = await createField(admin.actor, { label: 'Odometer', type: 'number', serviceTypeId: typeId });
    expect([one.key, two.key]).toEqual(['odometer', 'odometer_2']);
    expect(two.position).toBeGreaterThan(one.position);
  });

  it('is only for people who manage the workflow', async () => {
    await expect(
      createField(reception.actor, { label: 'Colour', type: 'text', serviceTypeId: typeId }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('lists a type’s fields and the business-wide ones, not archived ones', async () => {
    const wide = await createField(admin.actor, { label: 'Referred by', type: 'text' });
    const gone = await createField(admin.actor, { label: 'Old', type: 'text', serviceTypeId: typeId });
    await archiveField(admin.actor, gone.id);
    const keys = (await listFields(reception.actor, typeId)).map((f) => f.key);
    expect(keys).toContain(wide.key);
    expect(keys).not.toContain(gone.key);
    const all = (await listFields(admin.actor, typeId, { includeArchived: true })).map((f) => f.key);
    expect(all).toContain(gone.key);
    await restoreField(admin.actor, gone.id);
    expect((await listFields(reception.actor, typeId)).map((f) => f.key)).toContain(gone.key);
  });

  it('changes label, options and flags but never type or key', async () => {
    const field = await createField(admin.actor, {
      label: 'Fuel level',
      type: 'select',
      options: ['Empty', 'Full'],
      serviceTypeId: typeId,
    });
    const changed = await updateField(admin.actor, field.id, {
      label: 'Fuel',
      options: ['Empty', 'Half', 'Full'],
      isRequired: true,
      isPublic: true,
    });
    expect(changed).toMatchObject({ key: field.key, type: 'select', label: 'Fuel', isPublic: true });
    expect(changed.options).toEqual(['Empty', 'Half', 'Full']);
  });

  it('does not reach another business’s field', async () => {
    const other = await makeBusiness();
    const otherAdmin = await makeUser(other, 'admin');
    const field = await createField(admin.actor, { label: 'Private', type: 'text', serviceTypeId: typeId });
    await expect(updateField(otherAdmin.actor, field.id, { label: 'x', options: [] })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(archiveField(otherAdmin.actor, field.id)).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      createField(otherAdmin.actor, { label: 'Cross', type: 'text', serviceTypeId: typeId }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});
