import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { auditLog, customers, notes, tickets } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { withActor } from '@/server/db/with-actor';
import { createCustomer, updateCustomer } from '@/server/services/customers';
import { getLabelData, upsertPreset } from '@/server/services/labels';
import { addNote, listNotes } from '@/server/services/notes';
import { loadPermissionMap } from '@/server/services/permissions';
import { regenerateTag } from '@/server/services/qr';
import { requestUpload } from '@/server/services/photos';
import {
  createEstimate,
  listRecords,
  recordApproval,
  recordHandover,
  setHandoverCheck,
  recordInspection,
  recordRepair,
  recordTestResult,
} from '@/server/services/records';
import { dashboardCounts } from '@/server/services/search';
import {
  getSettings,
  listServiceTypeSettings,
  updateServiceType,
  updateSettings,
} from '@/server/services/tenancy';
import { assignTechnician, createTicket } from '@/server/services/tickets';
import { listStaff } from '@/server/services/users';
import { setHold, transition } from '@/server/services/workflow';
import { PERMISSIONS } from '@/shared/permissions/keys';
import { dbError, makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { fillTables, initialStage, makeTicket, uploadPhoto, userClient } from '../fixtures/data';

/**
 * AT3: each role does only what PLAN §6 lists, in the permission data, the database and the services.
 * ticket.read and customer.read scopes are covered by the database cases below. No service exists yet for
 * ticket.update, audit.read or workflow.manage.
 */
let businessId: string;
let technician: TestUser;
let reception: TestUser;
let mine: Awaited<ReturnType<typeof makeTicket>>;
let other: Awaited<ReturnType<typeof makeTicket>>;

beforeAll(async () => {
  businessId = await makeBusiness();
  technician = await makeUser(businessId, 'technician');
  reception = await makeUser(businessId, 'reception');
  mine = await makeTicket(businessId, { technicianId: technician.userId });
  other = await fillTables(businessId, reception);
});

describe('AT3: technician scope in the database', () => {
  it('sees only assigned tickets', async () => {
    const rows = await withActor(technician.actor, (tx) => tx.select({ id: tickets.id }).from(tickets));
    expect(rows).toEqual([{ id: mine.id }]);
  });

  it('sees only the customers of assigned tickets', async () => {
    const rows = await withActor(technician.actor, (tx) => tx.select({ id: customers.id }).from(customers));
    expect(rows).toEqual([{ id: mine.customerId }]);
  });

  it('cannot read or write notes of another ticket', async () => {
    expect(await withActor(technician.actor, (tx) => tx.select().from(notes))).toEqual([]);
    const message = await dbError(
      withActor(technician.actor, (tx) =>
        tx.insert(notes).values({ businessId, ticketId: other.id, body: 'x', authorType: 'staff' }),
      ),
    );
    expect(message).toMatch(/row-level security/);
  });

  it('can add a note to an assigned ticket', async () => {
    const [row] = await withActor(technician.actor, (tx) =>
      tx
        .insert(notes)
        .values({ businessId, ticketId: mine.id, body: 'mine', authorType: 'staff' })
        .returning(),
    );
    expect(row?.body).toBe('mine');
  });

  it('downloads photos of assigned tickets only', async () => {
    const own = `${businessId}/${mine.id}/${randomUUID()}.jpg`;
    const foreign = `${businessId}/${other.id}/${randomUUID()}.jpg`;
    await uploadPhoto(own);
    await uploadPhoto(foreign);
    const bucket = (await userClient(technician)).storage.from('ticket-photos');
    expect((await bucket.download(own)).error).toBeNull();
    expect((await bucket.download(foreign)).error).not.toBeNull();
  });

  it('cannot read the audit log', async () => {
    expect(await withActor(technician.actor, (tx) => tx.select().from(auditLog))).toEqual([]);
  });

  it('cannot create tickets or customers', async () => {
    const message = await dbError(
      withActor(technician.actor, (tx) =>
        tx.insert(customers).values({ businessId, fullName: 'x', phoneE164: '+971500000001' }),
      ),
    );
    expect(message).toMatch(/row-level security/);
  });
});

describe('AT3: reception in the database', () => {
  it('creates a customer and a ticket and gets them back (INSERT … RETURNING under RLS)', async () => {
    const { serviceTypeId, stageId } = await initialStage(businessId);
    const created = await withActor(reception.actor, async (tx) => {
      const [customer] = await tx
        .insert(customers)
        .values({ businessId, fullName: 'New', phoneE164: '+971500000002' })
        .returning();
      const [{ seq } = { seq: 0 }] = [...(await tx.execute(sql`select app.next_ticket_seq() + 1000 as seq`))];
      const [ticket] = await tx
        .insert(tickets)
        .values({
          businessId,
          seq: Number(seq),
          ticketNumber: `R-${String(seq)}`,
          customerId: customer!.id,
          serviceTypeId,
          stageId,
          itemType: 'Phone',
          problemDescription: 'screen',
        })
        .returning();
      return ticket;
    });
    expect(created?.itemType).toBe('Phone');
  });

  it('cannot edit configuration', async () => {
    const updated = await withActor(reception.actor, async (tx) => [
      ...(await tx.execute(sql`update service_types set name = 'x' returning 1`)),
    ]);
    expect(updated).toEqual([]);
    const [row] = await rawSql<{ n: number }>(
      sql`select count(*)::int as n from service_types where business_id = ${businessId} and name = 'x'`,
    );
    expect(row?.n).toBe(0);
  });
});

/** PLAN §6.2 written out again, so a slip in the product defaults is caught. A = all, S = assigned. */
const PLAN_MATRIX = `
business.settings.manage A - - -
user.manage              A - - -
service_type.manage      A - - -
label_preset.manage      A - - -
workflow.manage          A - - -
audit.read               A A - -
dashboard.view           A A A S
customer.read            A A A S
customer.create          A A A -
customer.update          A A A -
ticket.read              A A A S
ticket.create            A A A -
ticket.update            A A A -
ticket.assign            A A - -
ticket.reopen            A A - -
ticket.transition        A A A S
ticket.hold              A A A S
inspection.record        A A - S
repair.record            A A - S
test.record              A A - S
estimate.create          A A - S
approval.record          A A A -
handover.record          A A A -
note.create              A A A S
note.read_internal       A A A S
photo.upload             A A A S
qr.manage                A A A -
label.print              A A A -
billing.read             A - - -
billing.topup            A - - -
report.read              A A - -
report.export            A A - -
voice.manage             A - - -
voice.read               A A - -
callback.manage          A A A -
agent.lookup             - - - -
agent.note               - - - -
`;
const ROLES = ['admin', 'manager', 'reception', 'technician'] as const;

describe('AT3: default permissions', () => {
  const rows = PLAN_MATRIX.trim()
    .split('\n')
    .map((line) => line.trim().split(/\s+/));

  it.each(ROLES.map((role, column) => [role, column] as const))(
    '%s matches the plan',
    async (role, column) => {
      const user = await makeUser(businessId, role);
      const expected = Object.fromEntries(
        rows.flatMap(([key, ...scopes]) =>
          scopes[column] === '-' ? [] : [[key, scopes[column] === 'A' ? 'all' : 'assigned']],
        ),
      );
      expect(await loadPermissionMap(user.userId, businessId)).toEqual(expected);
    },
  );

  it('lists every permission key', () => {
    expect(rows.map(([key]) => key).sort()).toEqual(PERMISSIONS.map((p) => p.key).sort());
  });
});

describe('AT3: services', () => {
  const users = {} as Record<(typeof ROLES)[number], TestUser>;

  beforeAll(async () => {
    for (const role of ROLES) users[role] = await makeUser(businessId, role);
  });

  /** A ticket assigned to the technician, standing at the given step. */
  async function at(stage: string) {
    const { id, serviceTypeId } = await makeTicket(businessId, { technicianId: users.technician.userId });
    // Placed directly: how tickets travel is the business of AT1 and the workflow tests.
    await withSystem(async (tx) => {
      await tx.execute(sql`select set_config('qz.engine', 'on', true)`);
      const [target] = [
        ...(await tx.execute(
          sql`select id from workflow_stages where service_type_id = ${serviceTypeId} and key = ${stage}`,
        )),
      ];
      const stageId = String(target!.id);
      await tx.execute(sql`update tickets set stage_id = ${stageId} where id = ${id}`);
      await tx.execute(
        sql`insert into ticket_history (business_id, ticket_id, event, to_stage_id, actor_type)
            values (${businessId}, ${id}, 'stage_changed', ${stageId}, 'system')`,
      );
    });
    return id;
  }

  const when = '2026-03-05T10:00';
  const CASES: [string, readonly string[], (user: TestUser) => Promise<unknown>][] = [
    [
      'inspection.record',
      ['admin', 'manager', 'technician'],
      async (u) => recordInspection(u.actor, { ticketId: await at('inspection'), findings: 'x' }),
    ],
    [
      'estimate.create',
      ['admin', 'manager', 'technician'],
      async (u) => createEstimate(u.actor, { ticketId: await at('estimate'), amount: '1', currency: 'AED' }),
    ],
    [
      'approval.record',
      ['admin', 'manager', 'reception'],
      async (u) => {
        const ticketId = await at('approval');
        const estimate = await createEstimate(users.admin.actor, { ticketId, amount: '1', currency: 'AED' });
        return recordApproval(u.actor, {
          ticketId,
          estimateId: estimate.id,
          decision: 'approved',
          decidedByName: 'Customer',
          decidedAt: when,
        });
      },
    ],
    [
      'repair.record',
      ['admin', 'manager', 'technician'],
      async (u) => recordRepair(u.actor, { ticketId: await at('repair'), notes: 'x' }),
    ],
    [
      'test.record',
      ['admin', 'manager', 'technician'],
      async (u) => recordTestResult(u.actor, { ticketId: await at('testing'), outcome: 'passed' }),
    ],
    [
      'handover.record',
      ['admin', 'manager', 'reception'],
      async (u) => {
        const ticketId = await at('handover');
        // The ticket only closes once every item is ticked; the roles are compared on the handover itself.
        for (const item of (await listRecords(users.admin.actor, ticketId)).handoverItems)
          await setHandoverCheck(users.admin.actor, { ticketId, itemId: item.id, checked: true });
        return recordHandover(u.actor, { ticketId, collectedByName: 'Customer', collectedAt: when });
      },
    ],
    [
      'customer.create',
      ['admin', 'manager', 'reception'],
      (u) =>
        createCustomer(u.actor, {
          email: 'customer@example.com',
          fullName: 'New',
          phone: `050${Math.floor(1e6 + Math.random() * 9e6)}`,
        }),
    ],
    [
      'ticket.assign',
      ['admin', 'manager'],
      async (u) =>
        assignTechnician(u.actor, {
          ticketId: await at('intake'),
          technicianId: null,
          expectedVersion: 1,
        }),
    ],
    [
      'ticket.hold',
      ['admin', 'manager', 'reception', 'technician'],
      async (u) =>
        setHold(u.actor, { ticketId: await at('inspection'), reason: 'other', expectedVersion: 1 }),
    ],
    [
      'note.create',
      ['admin', 'manager', 'reception', 'technician'],
      async (u) => addNote(u.actor, { ticketId: await at('intake'), body: 'x' }),
    ],
    [
      'photo.upload',
      ['admin', 'manager', 'reception', 'technician'],
      async (u) =>
        requestUpload(u.actor, { ticketId: await at('intake'), contentType: 'image/jpeg', sizeBytes: 100 }),
    ],
    ['user.manage', ['admin'], (u) => listStaff(u.actor)],
    [
      'business.settings.manage',
      ['admin'],
      async (u) => updateSettings(u.actor, await getSettings(users.admin.actor)),
    ],
    ['qr.manage', ['admin', 'manager', 'reception'], async (u) => regenerateTag(u.actor, await at('intake'))],
    [
      'label.print',
      ['admin', 'manager', 'reception'],
      async (u) => getLabelData(u.actor, await at('intake')),
    ],
    [
      'label_preset.manage',
      ['admin'],
      (u) =>
        upsertPreset(u.actor, {
          name: `P ${randomUUID().slice(0, 8)}`,
          widthMm: 50,
          heightMm: 25,
          qrSizeMm: 20,
          fields: [],
        }),
    ],
    [
      'service_type.manage',
      ['admin'],
      async (u) => {
        const [type] = await listServiceTypeSettings(users.admin.actor);
        return updateServiceType(u.actor, type!);
      },
    ],
    ['dashboard.view', ['admin', 'manager', 'reception', 'technician'], (u) => dashboardCounts(u.actor)],
    [
      'ticket.create',
      ['admin', 'manager', 'reception'],
      async (u) =>
        createTicket(u.actor, {
          customerId: (await makeTicket(businessId)).customerId,
          serviceTypeId: (await initialStage(businessId)).serviceTypeId,
          items: [{ itemType: 'Phone', problem: 'Cracked screen' }],
        }),
    ],
    [
      'customer.update',
      ['admin', 'manager', 'reception'],
      async (u) =>
        updateCustomer(u.actor, {
          id: (await makeTicket(businessId)).customerId,
          fullName: 'Renamed',
          email: 'customer@example.com',
          phone: `050${Math.floor(1e6 + Math.random() * 9e6)}`,
        }),
    ],
    [
      // The one forward move that the default workflow gives to all four roles.
      'ticket.transition',
      ['admin', 'manager', 'reception', 'technician'],
      async (u) => {
        const ticketId = await at('estimate');
        await createEstimate(users.admin.actor, { ticketId, amount: '1', currency: 'AED' });
        return transition(u.actor, { ticketId, expectedFromStageKey: 'estimate', toStageKey: 'approval' });
      },
    ],
    [
      'ticket.reopen',
      ['admin', 'manager'],
      async (u) => {
        const ticketId = await at('intake');
        await transition(users.admin.actor, {
          ticketId,
          expectedFromStageKey: 'intake',
          toStageKey: 'cancelled',
          reason: 'x',
        });
        return transition(u.actor, {
          ticketId,
          expectedFromStageKey: 'cancelled',
          toStageKey: 'intake',
          reason: 'x',
        });
      },
    ],
  ];

  describe.each(CASES)('%s', (_permission, allowed, run) => {
    it.each(ROLES)('%s', async (role) => {
      const attempt = run(users[role]);
      if (allowed.includes(role)) await attempt;
      else await expect(attempt).rejects.toMatchObject({ code: 'QZ_FORBIDDEN' });
    });
  });

  // Every default role may read internal notes, so this one is checked by taking the grant away.
  it('hides internal notes without note.read_internal', async () => {
    const ticketId = await at('intake');
    await addNote(users.admin.actor, { ticketId, body: 'internal' });
    const { actor } = users.reception;
    const without = { ...actor, permissions: { ...actor.permissions, 'note.read_internal': undefined } };
    expect(await listNotes(actor, ticketId)).toHaveLength(1);
    expect(await listNotes(without, ticketId)).toEqual([]);
  });

  it('a technician can neither record on nor read an unassigned ticket', async () => {
    const { id } = await makeTicket(businessId);
    const refused = { code: 'QZ_NOT_FOUND' };
    await expect(
      recordInspection(users.technician.actor, { ticketId: id, findings: 'x' }),
    ).rejects.toMatchObject(refused);
    await expect(listRecords(users.technician.actor, id)).rejects.toMatchObject(refused);
  });
});
