import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { toActionResult } from '@/server/lib/action-result';
import {
  createCustomer,
  findByPhone,
  getCustomer,
  searchCustomers,
  updateCustomer,
} from '@/server/services/customers';
import { archiveField, createField } from '@/server/services/fields';
import { addNote, correctNote, listNotes } from '@/server/services/notes';
import {
  createTicket,
  getTicket,
  getTimeline,
  listServiceTypes,
  listTickets,
} from '@/server/services/tickets';
import { createStaffUser, deactivate, listStaff, listTechnicians, setRole } from '@/server/services/users';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';

const PHONE = '+971501234567';
const LOCAL_PHONE = '050 123 4567';

let businessId: string;
let admin: TestUser;
let reception: TestUser;
let technician: TestUser;
let serviceTypeId: string;

beforeAll(async () => {
  businessId = await makeBusiness();
  admin = await makeUser(businessId, 'admin');
  reception = await makeUser(businessId, 'reception');
  technician = await makeUser(businessId, 'technician');
  const types = await listServiceTypes(reception.actor);
  serviceTypeId = types[0]!.id;
});

const intake = (extra: Record<string, unknown> = {}) => ({
  phone: `05${Math.floor(Math.random() * 1e8)}`.padEnd(10, '1'),
  fullName: 'Asha Menon',
  email: 'customer@example.com',
  serviceTypeId,
  items: [{ itemType: 'Laptop', problem: 'Screen flickers' }],
  ...extra,
});

/** Runs fn and returns everything written to stdout and stderr meanwhile. */
async function captureLogs(fn: () => Promise<unknown>): Promise<string> {
  let output = '';
  const capture = (chunk: unknown) => {
    output += String(chunk);
    return true;
  };
  const spies = [
    vi.spyOn(process.stdout, 'write').mockImplementation(capture),
    vi.spyOn(process.stderr, 'write').mockImplementation(capture),
  ];
  try {
    await fn();
  } finally {
    spies.forEach((spy) => spy.mockRestore());
  }
  return output;
}

describe('customers', () => {
  it('stores E.164, finds by local number and refuses a duplicate', async () => {
    const created = await createCustomer(reception.actor, {
      email: 'customer@example.com',
      fullName: 'Ravi Kumar',
      phone: LOCAL_PHONE,
    });
    expect(created.phone).toBe(PHONE);
    expect((await findByPhone(reception.actor, LOCAL_PHONE))?.id).toBe(created.id);
    expect((await searchCustomers(reception.actor, { q: '0501234567' })).map((c) => c.id)).toEqual([
      created.id,
    ]);
    await expect(
      createCustomer(reception.actor, {
        fullName: 'Someone Else',
        phone: PHONE,
        email: 'someone@example.com',
      }),
    ).rejects.toMatchObject({ code: 'QZ_DUPLICATE_PHONE' });
    await expect(findByPhone(reception.actor, '12')).rejects.toThrow();
  });

  it('keeps full phone numbers and emails out of the audit log, events and logs', async () => {
    const phone = '+971502223334';
    const email = 'private.person@example.test';
    let id = '';
    const logs = await captureLogs(async () => {
      id = (await createCustomer(reception.actor, { fullName: 'Private Person', phone, email })).id;
      await updateCustomer(reception.actor, { id, fullName: 'Private P', phone, email });
      const duplicate = await toActionResult(() =>
        createCustomer(reception.actor, { fullName: 'Copy', phone, email }),
      );
      expect(duplicate).toMatchObject({ ok: false, error: { code: 'QZ_DUPLICATE_PHONE' } });
      // A full intake run: new customer and ticket, then lookup and search.
      const intakeResult = await toActionResult(() =>
        createTicket(reception.actor, intake({ phone: '0502223335', email })),
      );
      expect(intakeResult.ok).toBe(true);
      await findByPhone(reception.actor, '0502223335');
      await searchCustomers(reception.actor, { q: '0502223335' });
      // An unexpected database error carries the query parameters; the logger must clean them.
      const unexpected = await toActionResult(() =>
        rawSql(sql`insert into customers (business_id, full_name, phone_e164)
                   values (${businessId}, 'Copy', ${phone})`),
      );
      expect(unexpected).toMatchObject({ ok: false, error: { code: 'QZ_INTERNAL' } });
    });
    expect(logs).toContain('unhandled error');
    expect(logs).not.toContain('502223334');
    expect(logs).not.toContain('502223335');
    expect(logs).not.toContain(email);

    const stored = JSON.stringify([
      await rawSql(sql`select before, after from audit_log where entity_id = ${id}`),
      await rawSql(sql`select payload from events where aggregate_id = ${id}`),
    ]);
    expect(stored).toContain('+971*******34');
    expect(stored).not.toContain('502223334');
    expect(stored).not.toContain(email);
  });

  it('is closed to a technician', async () => {
    const unrelated = await createCustomer(reception.actor, {
      fullName: 'Not Theirs',
      phone: '0504445556',
      email: 'not.theirs@example.com',
    });
    await expect(getCustomer(technician.actor, unrelated.id)).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
    await expect(searchCustomers(technician.actor)).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
    await expect(
      createCustomer(technician.actor, {
        email: 'customer@example.com',
        fullName: 'X Y',
        phone: '0505556667',
      }),
    ).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
  });
});

describe('tickets', () => {
  it('refuses a promised date in the past, on the date field, and creates nothing', async () => {
    const result = await toActionResult(() =>
      createTicket(
        reception.actor,
        intake({ email: 'customer@example.com', fullName: 'Past Date', expectedDate: '2020-01-01' }),
      ),
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.fieldErrors?.expectedDate?.[0]).toBeTruthy();
    // With the full path, so the form can mark the date field itself.
    if (!result.ok) expect(result.error.issues?.map((i) => i.path)).toContain('expectedDate');
    const soon = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
    const ok = await createTicket(reception.actor, intake({ expectedDate: soon }));
    expect((await getTicket(reception.actor, ok.id)).expectedDate).toBe(soon);
  });

  it('creates the customer, number, history, audit and event together', async () => {
    const { id, ticketNumber } = await createTicket(reception.actor, intake());
    expect(ticketNumber).toMatch(/-\d{6}$/);
    const ticket = await getTicket(reception.actor, id);
    expect(ticket.customerName).toBe('Asha Menon');
    expect(ticket.customerPhone).toMatch(/^\+9715/);
    expect((await getTimeline(reception.actor, id)).map((e) => e.type)).toEqual(['created']);
    const [row] = await rawSql<{ audits: number; events: number }>(sql`
      select (select count(*)::int from audit_log where entity_id = ${id} and action = 'ticket.create') as audits,
             (select count(*)::int from events where aggregate_id = ${id} and type = 'ticket.created') as events`);
    expect(row).toEqual({ audits: 1, events: 1 });
  });

  it('numbers each business from 1 and never repeats under parallel intake', async () => {
    const other = await makeBusiness();
    const clerk = await makeUser(other, 'reception');
    const [type] = await listServiceTypes(clerk.actor);
    const results = await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        createTicket(clerk.actor, {
          ...intake({ serviceTypeId: type!.id }),
          phone: `05011100${String(i).padStart(2, '0')}`,
        }),
      ),
    );
    const numbers = results.map((r) => Number(r.ticketNumber.split('-').at(-1))).sort((a, b) => a - b);
    expect(numbers).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));

    const second = await makeBusiness();
    const secondClerk = await makeUser(second, 'reception');
    const [secondType] = await listServiceTypes(secondClerk.actor);
    const first = await createTicket(secondClerk.actor, intake({ serviceTypeId: secondType!.id }));
    expect(first.ticketNumber).toMatch(/-000001$/);
  });

  it('leaves no customer behind when the ticket is refused', async () => {
    const phone = '0507778889';
    await expect(
      createTicket(reception.actor, intake({ phone, serviceTypeId: randomUUID() })),
    ).rejects.toMatchObject({ code: 'QZ_SERVICE_TYPE' });
    await expect(
      createTicket(admin.actor, intake({ phone, assignedTechnicianId: reception.userId })),
    ).rejects.toMatchObject({ code: 'QZ_NOT_TECHNICIAN' });
    expect(await findByPhone(reception.actor, phone)).toBeNull();
  });

  it('shows a technician only assigned tickets', async () => {
    const mine = await createTicket(admin.actor, intake({ assignedTechnicianId: technician.userId }));
    const notMine = await createTicket(reception.actor, intake());
    expect((await listTickets(technician.actor)).map((t) => t.id)).toEqual([mine.id]);
    expect((await getTicket(technician.actor, mine.id)).customerPhone).toBeTruthy();
    await expect(getTicket(technician.actor, notMine.id)).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
    await expect(listNotes(technician.actor, notMine.id)).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
    await expect(createTicket(technician.actor, intake())).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
    await expect(
      createTicket(reception.actor, intake({ assignedTechnicianId: technician.userId })),
    ).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
  });
});

describe('notes', () => {
  it('corrects by adding a row, once, by the author only', async () => {
    const { id: ticketId } = await createTicket(reception.actor, intake());
    const first = await addNote(reception.actor, { ticketId, body: 'Charger recieved' });
    await expect(correctNote(admin.actor, { noteId: first.id, body: 'No' })).rejects.toMatchObject({
      code: 'QZ_NOT_AUTHOR',
    });
    await correctNote(reception.actor, { noteId: first.id, body: 'Charger received' });
    await expect(correctNote(reception.actor, { noteId: first.id, body: 'Again' })).rejects.toMatchObject({
      code: 'QZ_SUPERSEDED',
    });

    const [note, ...rest] = await listNotes(reception.actor, ticketId);
    expect(rest).toEqual([]);
    expect(note!.body).toBe('Charger received');
    expect(note!.previous.map((p) => p.body)).toEqual(['Charger recieved']);
    expect((await getTimeline(reception.actor, ticketId)).map((e) => e.type)).toEqual([
      'created',
      'noteAdded',
      'noteCorrected',
    ]);
  });
});

describe('staff', () => {
  it('lets an admin create, re-role and deactivate others, but not themselves', async () => {
    const email = `new-${randomUUID().slice(0, 8)}@example.test`;
    const input = { email, displayName: 'New Person', roleKey: 'technician' };
    await expect(createStaffUser(reception.actor, input)).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
    const { temporaryPassword } = await createStaffUser(admin.actor, input);
    expect(temporaryPassword.length).toBeGreaterThanOrEqual(16);
    await expect(createStaffUser(admin.actor, input)).rejects.toMatchObject({ code: 'QZ_EMAIL_IN_USE' });

    const person = (await listStaff(admin.actor)).find((s) => s.email === email)!;
    const technicians = (await listTechnicians(admin.actor)).map((t) => t.userId);
    expect(technicians.sort()).toEqual([technician.userId, person.userId].sort());
    await setRole(admin.actor, { membershipId: person.membershipId, roleKey: 'reception' });
    await deactivate(admin.actor, { membershipId: person.membershipId });
    const after = (await listStaff(admin.actor)).find((s) => s.email === email)!;
    expect(after).toMatchObject({ roleKey: 'reception', isActive: false });

    const self = (await listStaff(admin.actor)).find((s) => s.userId === admin.userId)!;
    await expect(deactivate(admin.actor, { membershipId: self.membershipId })).rejects.toMatchObject({
      code: 'QZ_SELF_CHANGE',
    });
  });
});

describe('custom fields at intake', () => {
  it('validates, stores and shows custom field values, and keeps them out of the audit log', async () => {
    const biz = await makeBusiness();
    const boss = await makeUser(biz, 'admin');
    const desk = await makeUser(biz, 'reception');
    const type = (await listServiceTypes(desk.actor))[0]!.id;
    const odometer = await createField(boss.actor, {
      label: 'Odometer',
      type: 'number',
      isRequired: true,
      serviceTypeId: type,
    });
    const fuel = await createField(boss.actor, {
      label: 'Fuel',
      type: 'select',
      options: ['Empty', 'Full'],
      serviceTypeId: type,
    });
    const base = {
      phone: '0509876543',
      fullName: 'Lena Park',
      email: 'customer@example.com',
      serviceTypeId: type,
      items: [{ itemType: 'Sedan', problem: 'Noise' }],
    };

    await expect(createTicket(desk.actor, base)).rejects.toThrow(); // required field missing
    await expect(createTicket(desk.actor, { ...base, customFields: { odometer: 'x' } })).rejects.toThrow();
    await expect(
      createTicket(desk.actor, { ...base, customFields: { odometer: 1, ghost: 1 } }),
    ).rejects.toThrow();
    await expect(
      createTicket(desk.actor, { ...base, customFields: { odometer: 1, fuel: 'Quarter' } }),
    ).rejects.toThrow();

    const { id } = await createTicket(desk.actor, {
      ...base,
      customFields: { odometer: 120000, fuel: 'Full' },
    });
    const stored = await rawSql<{ custom_fields: unknown }>(
      sql`select custom_fields from tickets where id = ${id}`,
    );
    expect(stored[0]!.custom_fields).toEqual({ odometer: 120000, fuel: 'Full' });

    const detail = await getTicket(desk.actor, id);
    expect(detail.customFields).toEqual([
      expect.objectContaining({ key: 'odometer', label: 'Odometer', value: 120000 }),
      expect.objectContaining({ key: 'fuel', label: 'Fuel', value: 'Full' }),
    ]);

    const audit = JSON.stringify(
      await rawSql(sql`select before, after from audit_log where entity_id = ${id}`),
    );
    expect(audit).toContain('customFieldKeys');
    expect(audit).not.toContain('120000');

    // Archiving a field keeps the value on tickets that already have it.
    await archiveField(boss.actor, fuel.id);
    expect((await getTicket(desk.actor, id)).customFields.map((f) => f.key)).toEqual(['odometer', 'fuel']);
    await archiveField(boss.actor, odometer.id);
  });

  it('refuses a field that belongs to another business', async () => {
    const other = await makeBusiness();
    const otherAdmin = await makeUser(other, 'admin');
    const foreign = await createField(otherAdmin.actor, { label: 'Foreign', type: 'text' });
    await expect(
      createTicket(reception.actor, { ...intake(), customFields: { [foreign.key]: 'x' } }),
    ).rejects.toThrow();
  });
});
