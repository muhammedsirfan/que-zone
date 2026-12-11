import { createClient } from '@supabase/supabase-js';
import { sql } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { withActor } from '@/server/db/with-actor';
import { withSystem } from '@/server/db/system';
import { getEnv } from '@/server/env';
import { createField } from '@/server/services/fields';
import {
  confirmUpload,
  getSignature,
  listPhotos,
  removePhoto,
  requestUpload,
} from '@/server/services/photos';
import { searchTickets } from '@/server/services/search';
import {
  addItem,
  createTicket,
  getTicket,
  listItems,
  listServiceTypes,
  listTickets,
  removeItem,
  updateCustomFields,
  updateItem,
} from '@/server/services/tickets';
import { makeBusiness, makeUser, rawSql, type TestUser } from '../fixtures';

let businessId: string;
let reception: TestUser;
let technician: TestUser;
let serviceTypeId: string;

beforeAll(async () => {
  businessId = await makeBusiness();
  reception = await makeUser(businessId, 'reception');
  technician = await makeUser(businessId, 'technician');
  serviceTypeId = (await listServiceTypes(reception.actor))[0]!.id;
});

const serial = () => `SN${Math.floor(Math.random() * 1e9)}`;

async function intake(items: Record<string, unknown>[] = [{ itemType: 'Laptop', problem: 'No power' }]) {
  const { id } = await createTicket(reception.actor, {
    phone: `05${Math.floor(Math.random() * 1e8)}`.padEnd(10, '1'),
    fullName: 'Asha Menon',
    email: 'customer@example.com',
    serviceTypeId,
    items,
  });
  return id;
}

/** Places a ticket at a step directly; how tickets travel is tested elsewhere. */
async function moveTo(ticketId: string, key: string) {
  await withSystem(async (tx) => {
    await tx.execute(sql`select set_config('qz.engine', 'on', true)`);
    await tx.execute(sql`update tickets t set stage_id = s.id, version = t.version + 1
      from workflow_stages s where t.id = ${ticketId} and s.service_type_id = t.service_type_id and s.key = ${key}`);
  });
}

const version = async (ticketId: string) => (await getTicket(reception.actor, ticketId)).version;

describe('ticket items', () => {
  it('creates a ticket with several items; the ticket columns mirror the first', async () => {
    const id = await intake([
      {
        itemType: 'Laptop',
        brand: 'Dell',
        identifier: 'cn-1',
        accessories: ['Charger', 'Bag'],
        problem: 'No power',
      },
      { itemType: 'Monitor', brand: 'Dell' },
    ]);
    const ticket = await getTicket(reception.actor, id);
    expect(ticket.items.map((i) => i.itemType)).toEqual(['Laptop', 'Monitor']);
    expect(ticket.items[0]!.accessories).toEqual(['Charger', 'Bag']);
    expect(ticket.itemIdentifier).toBe('cn-1');
    expect(ticket.problemDescription).toBe('No power');
    expect(ticket.editWindow).toEqual({ edit: true, remove: true });
    const [summary] = await listTickets(reception.actor, { ids: [id] });
    expect(summary!.itemCount).toBe(2);
  });

  it('saves the intake note as an internal note', async () => {
    const { id } = await createTicket(reception.actor, {
      phone: `05${Math.floor(Math.random() * 1e8)}`.padEnd(10, '2'),
      fullName: 'Note Person',
      email: 'customer@example.com',
      serviceTypeId,
      items: [{ itemType: 'Phone', problem: 'Cracked' }],
      intakeNote: 'Customer will call at 5',
    });
    const [note] = await rawSql<{ body: string; is_internal: boolean }>(
      sql`select body, is_internal from notes where ticket_id = ${id}`,
    );
    expect(note).toEqual({ body: 'Customer will call at 5', is_internal: true });
  });

  it('edits, adds and removes items, bumping the version and keeping the mirror', async () => {
    const id = await intake();
    const [first] = await listItems(reception.actor, id);
    await updateItem(reception.actor, {
      ticketId: id,
      expectedVersion: await version(id),
      itemId: first!.id,
      item: { itemType: 'Laptop', model: 'XPS 13', problem: 'Fan noise' },
    });
    let ticket = await getTicket(reception.actor, id);
    expect(ticket.itemModel).toBe('XPS 13');
    expect(ticket.problemDescription).toBe('Fan noise');

    const { id: second } = await addItem(reception.actor, {
      ticketId: id,
      expectedVersion: ticket.version,
      item: { itemType: 'Charger', problem: 'Cable frayed' },
    });
    // Removing the first item makes the second the mirror, problem included.
    await removeItem(reception.actor, {
      ticketId: id,
      expectedVersion: await version(id),
      itemId: first!.id,
    });
    ticket = await getTicket(reception.actor, id);
    expect(ticket.items.map((i) => i.id)).toEqual([second]);
    expect(ticket.itemType).toBe('Charger');
    expect(ticket.problemDescription).toBe('Cable frayed');

    const audit = await rawSql<{ action: string }>(
      sql`select action from audit_log where entity_id = ${id} and action like 'ticket.item_%' order by occurred_at`,
    );
    expect(audit.map((a) => a.action)).toEqual([
      'ticket.item_update',
      'ticket.item_add',
      'ticket.item_remove',
    ]);
  });

  it('refuses a stale version, the last item and a technician', async () => {
    const id = await intake();
    const [only] = await listItems(reception.actor, id);
    const v = await version(id);
    const item = { itemType: 'Laptop' };
    await expect(
      updateItem(reception.actor, { ticketId: id, expectedVersion: v + 1, itemId: only!.id, item }),
    ).rejects.toMatchObject({ code: 'QZ_STALE' });
    await expect(
      removeItem(reception.actor, { ticketId: id, expectedVersion: v, itemId: only!.id }),
    ).rejects.toMatchObject({ code: 'QZ_ITEM_LAST' });
    // No item may be left without a problem: the only problem cannot be cleared.
    await expect(
      updateItem(reception.actor, { ticketId: id, expectedVersion: v, itemId: only!.id, item }),
    ).rejects.toMatchObject({ code: 'QZ_ITEM_PROBLEM' });
    const { id: extra } = await addItem(reception.actor, {
      ticketId: id,
      expectedVersion: v,
      item: { itemType: 'Bag' },
    });
    await expect(
      removeItem(reception.actor, { ticketId: id, expectedVersion: v + 1, itemId: only!.id }),
    ).rejects.toMatchObject({ code: 'QZ_ITEM_PROBLEM' });
    expect(extra).toBeTruthy();
    await withSystem((tx) =>
      tx.execute(sql`update tickets set assigned_technician_id = ${technician.userId} where id = ${id}`),
    );
    await expect(
      updateItem(technician.actor, { ticketId: id, expectedVersion: v, itemId: only!.id, item }),
    ).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
  });

  it('allows removal only before Estimate and edits only before Repair (Q61)', async () => {
    const id = await intake([{ itemType: 'Laptop', problem: 'x' }, { itemType: 'Bag' }]);
    const [, bag] = await listItems(reception.actor, id);
    await moveTo(id, 'estimate');
    expect((await getTicket(reception.actor, id)).editWindow).toEqual({ edit: true, remove: false });
    await expect(
      removeItem(reception.actor, { ticketId: id, expectedVersion: await version(id), itemId: bag!.id }),
    ).rejects.toMatchObject({ code: 'QZ_ITEM_NOT_REMOVABLE' });
    await updateItem(reception.actor, {
      ticketId: id,
      expectedVersion: await version(id),
      itemId: bag!.id,
      item: { itemType: 'Laptop bag' },
    });

    await moveTo(id, 'repair');
    expect((await getTicket(reception.actor, id)).editWindow).toEqual({ edit: false, remove: false });
    await expect(
      addItem(reception.actor, {
        ticketId: id,
        expectedVersion: await version(id),
        item: { itemType: 'Mouse' },
      }),
    ).rejects.toMatchObject({ code: 'QZ_ITEM_LOCKED' });
  });

  it('finds a ticket by the serial number of any item, ignoring case', async () => {
    const code = serial();
    const id = await intake([
      { itemType: 'Laptop', problem: 'x' },
      { itemType: 'Phone', identifier: code },
    ]);
    const found = await searchTickets(reception.actor, { q: code.toLowerCase() });
    expect(found.tickets.map((t) => t.id)).toEqual([id]);
  });

  it('changes custom field values after intake, validated like at intake', async () => {
    const { admin } = { admin: await makeUser(businessId, 'admin') };
    await createField(admin.actor, { label: 'Colour', type: 'text', serviceTypeId });
    const id = await intake();
    await updateCustomFields(reception.actor, {
      ticketId: id,
      expectedVersion: await version(id),
      customFields: { colour: 'Silver' },
    });
    const ticket = await getTicket(reception.actor, id);
    expect(ticket.customFields.map((f) => [f.key, f.value])).toEqual([['colour', 'Silver']]);
    await expect(
      updateCustomFields(reception.actor, {
        ticketId: id,
        expectedVersion: ticket.version,
        customFields: { unknown_key: 'x' },
      }),
    ).rejects.toThrow();
  });

  it('keeps items of another business out of reach', async () => {
    const id = await intake();
    const otherBusiness = await makeBusiness();
    const outsider = await makeUser(otherBusiness, 'admin');
    const rows = await withActor(outsider.actor, async (tx) => [
      ...(await tx.execute(sql`select id from ticket_items where ticket_id = ${id}`)),
    ]);
    expect(rows).toEqual([]);
    await expect(listItems(outsider.actor, id)).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
  });
});

describe('signature and photo removal', () => {
  async function put(ticketId: string, kind: 'intake' | 'signature', contentType: string) {
    const ticket = await requestUpload(reception.actor, { ticketId, kind, contentType, sizeBytes: 10 });
    const env = getEnv();
    const client = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error } = await client.storage
      .from('ticket-photos')
      .uploadToSignedUrl(ticket.path, ticket.token, new Blob(['0123456789'], { type: contentType }), {
        contentType,
      });
    expect(error).toBeNull();
    return confirmUpload(reception.actor, { ticketId, kind, path: ticket.path });
  }

  it('keeps the signature apart from the photos, replacing an older one', async () => {
    const id = await intake();
    await put(id, 'intake', 'image/jpeg');
    await put(id, 'signature', 'image/png');
    const latest = await put(id, 'signature', 'image/png');
    expect(await listPhotos(reception.actor, id)).toHaveLength(1);
    expect((await getSignature(reception.actor, id))?.id).toBe(latest.id);
    await expect(
      requestUpload(reception.actor, {
        ticketId: id,
        kind: 'signature',
        contentType: 'image/jpeg',
        sizeBytes: 10,
      }),
    ).rejects.toMatchObject({ code: 'QZ_PHOTO_TYPE' });
  });

  it('removes a photo for staff with ticket.update only', async () => {
    const id = await intake();
    await withSystem((tx) =>
      tx.execute(sql`update tickets set assigned_technician_id = ${technician.userId} where id = ${id}`),
    );
    const photo = await put(id, 'intake', 'image/jpeg');
    await expect(removePhoto(technician.actor, { ticketId: id, photoId: photo.id })).rejects.toMatchObject({
      code: 'QZ_FORBIDDEN',
    });
    await removePhoto(reception.actor, { ticketId: id, photoId: photo.id });
    expect(await listPhotos(reception.actor, id)).toEqual([]);
  });
});
