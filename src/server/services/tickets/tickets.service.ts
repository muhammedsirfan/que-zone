import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { customers, memberships, serviceTypes, tickets, workflowStages } from '@/server/db/schema';
import { currentTx, withActor } from '@/server/db/with-actor';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
  WorkflowError,
} from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import { createCustomer, getCustomer } from '@/server/services/customers';
import * as events from '@/server/services/events';
import { listFields } from '@/server/services/fields';
import { addNote } from '@/server/services/notes';
import { assertCan, assertCanOnTicket, scopeOf, type ActorContext } from '@/server/services/permissions';
import { getBusiness, nextTicketNumber } from '@/server/services/tenancy';
import { listTechnicians } from '@/server/services/users';
import { editWindow, initialStageId, recordAssigned, recordCreated } from '@/server/services/workflow';
import { buildValuesSchema, type FieldDefinition, type FieldValue } from '@/shared/schemas/fields';
import { toZonedInput } from '@/shared/domain/dates';
import { IntakeSchema } from '@/shared/schemas/tickets';
import { AssignTechnicianSchema } from '@/shared/schemas/workflow';
import { STRINGS } from '@/shared/strings/en';
import { insertItems, listItems } from './items.service';

export async function listServiceTypes(
  actor: ActorContext,
): Promise<{ id: string; name: string; itemIdentifierLabel: string }[]> {
  return withActor(actor, (tx) =>
    tx
      .select({
        id: serviceTypes.id,
        name: serviceTypes.name,
        itemIdentifierLabel: serviceTypes.itemIdentifierLabel,
      })
      .from(serviceTypes)
      .where(
        and(
          eq(serviceTypes.businessId, actor.businessId),
          eq(serviceTypes.isActive, true),
          isNull(serviceTypes.deletedAt),
        ),
      )
      .orderBy(serviceTypes.name),
  );
}

export async function createTicket(
  actor: ActorContext,
  raw: unknown,
): Promise<{ id: string; ticketNumber: string }> {
  const input = IntakeSchema.parse(raw);
  assertCan(actor, 'ticket.create');
  if (input.assignedTechnicianId) assertCan(actor, 'ticket.assign');

  // One transaction: a failure leaves neither a customer nor a used ticket number behind.
  // The "we have received it" email goes out once it has committed, not with the next change (a caller
  // with its own transaction dispatches after its own commit).
  const joined = !!currentTx();
  const created = await withActor(actor, async (tx) => {
    const types = await listServiceTypes(actor);
    if (!types.some((t) => t.id === input.serviceTypeId)) {
      throw new ValidationError(undefined, 'QZ_SERVICE_TYPE', STRINGS.errors.QZ_SERVICE_TYPE);
    }
    if (input.assignedTechnicianId) {
      const technicians = await listTechnicians(actor);
      if (!technicians.some((t) => t.userId === input.assignedTechnicianId)) {
        throw new ValidationError(undefined, 'QZ_NOT_TECHNICIAN', STRINGS.errors.QZ_NOT_TECHNICIAN);
      }
    }
    const business = await getBusiness(actor);
    // A promised date in the past would make the ticket overdue at once and tell the customer a wrong date.
    if (input.expectedDate && input.expectedDate < toZonedInput(new Date(), business.timezone).slice(0, 10)) {
      throw new z.ZodError([
        {
          code: 'custom',
          path: ['expectedDate'],
          message: STRINGS.validation.dateInPast,
          input: input.expectedDate,
        },
      ]);
    }
    const definitions = await listFields(actor, input.serviceTypeId);
    const parsedFields = buildValuesSchema(definitions).safeParse(input.customFields ?? {});
    if (!parsedFields.success) {
      // The paths say which field, under `customFields`, so the form can show the message there.
      throw new z.ZodError(
        parsedFields.error.issues.map((issue) => ({ ...issue, path: ['customFields', ...issue.path] })),
      );
    }
    const customFields = parsedFields.data;
    const customer = input.customerId
      ? await getCustomer(actor, input.customerId)
      : await createCustomer(actor, {
          fullName: input.fullName,
          phone: input.phone,
          email: input.email,
          preferredLanguage: input.preferredLanguage,
          recordingConsent: input.recordingConsent,
        });

    const stageId = await initialStageId(actor, input.serviceTypeId);
    const first = input.items[0]!;
    const details = {
      serviceTypeId: input.serviceTypeId,
      priority: input.priority,
      // Deprecated mirror of the first item (M15).
      itemType: first.itemType,
      itemBrand: first.brand,
      itemModel: first.model,
      itemIdentifier: first.identifier,
      itemConditionNotes: first.conditionNotes,
      problemDescription: first.problem!,
      expectedDate: input.expectedDate,
      assignedTechnicianId: input.assignedTechnicianId,
      customerId: customer.id,
    };
    const [row] = await tx
      .insert(tickets)
      .values({
        ...details,
        ...(await nextTicketNumber(tx, business.ticketPrefix)),
        businessId: actor.businessId,
        createdBy: actor.userId,
        stageId,
        customFields,
      })
      .returning({ id: tickets.id, ticketNumber: tickets.ticketNumber });
    if (!row) throw new Error('Insert returned no row');

    await insertItems(tx, actor, row.id, input.items);
    await recordCreated(actor, row.id, stageId);
    if (input.intakeNote)
      await addNote(actor, { ticketId: row.id, body: input.intakeNote, isInternal: true });
    await audit.record(tx, actor, 'ticket.create', 'ticket', row.id, undefined, {
      ...details,
      items: input.items,
      // Keys only: a value may be personal (PLAN Q57).
      customFieldKeys: Object.keys(customFields),
      ticketNumber: row.ticketNumber,
    });
    await events.emit(tx, actor, 'ticket.created', 'ticket', row.id, {
      ticketId: row.id,
      serviceTypeId: input.serviceTypeId,
    });
    return row;
  });
  if (!joined) await events.dispatchPending();
  return created;
}

const summaryColumns = {
  id: tickets.id,
  ticketNumber: tickets.ticketNumber,
  itemType: tickets.itemType,
  itemBrand: tickets.itemBrand,
  itemModel: tickets.itemModel,
  priority: tickets.priority,
  expectedDate: tickets.expectedDate,
  createdAt: tickets.createdAt,
  serviceTypeId: tickets.serviceTypeId,
  stageKey: workflowStages.key,
  stageName: workflowStages.name,
  stageAllowsHold: workflowStages.allowsHold,
  onHold: tickets.onHold,
  holdReason: tickets.holdReason,
  closedAt: tickets.closedAt,
  resolution: tickets.resolution,
  customerName: customers.fullName,
  technicianName: memberships.displayName,
  itemCount: sql<number>`(select count(*) from ticket_items i
    where i.ticket_id = ${tickets.id} and i.business_id = ${tickets.businessId} and i.deleted_at is null)`.mapWith(
    Number,
  ),
};

const technicianJoin = and(
  eq(memberships.userId, tickets.assignedTechnicianId),
  eq(memberships.businessId, tickets.businessId),
);

export async function listTickets(
  actor: ActorContext,
  options: { customerId?: string; ids?: string[] } = {},
) {
  const scope = scopeOf(actor, 'ticket.read');
  if (!scope || !actor.userId) throw new ForbiddenError();
  const own = scope === 'assigned' ? eq(tickets.assignedTechnicianId, actor.userId) : undefined;
  if (options.customerId && !z.uuid().safeParse(options.customerId).success) throw new NotFoundError();
  return withActor(actor, (tx) =>
    tx
      .select(summaryColumns)
      .from(tickets)
      .innerJoin(workflowStages, eq(workflowStages.id, tickets.stageId))
      .leftJoin(customers, eq(customers.id, tickets.customerId))
      .leftJoin(memberships, technicianJoin)
      .where(
        and(
          eq(tickets.businessId, actor.businessId),
          isNull(tickets.deletedAt),
          own,
          options.customerId ? eq(tickets.customerId, options.customerId) : undefined,
          options.ids ? inArray(tickets.id, options.ids) : undefined,
        ),
      )
      .orderBy(desc(tickets.createdAt), desc(tickets.seq))
      .limit(100),
  );
}

export type TicketSummary = Awaited<ReturnType<typeof listTickets>>[number];

export async function getTicket(actor: ActorContext, id: string) {
  if (!scopeOf(actor, 'ticket.read')) throw new ForbiddenError();
  if (!z.uuid().safeParse(id).success) throw new NotFoundError();
  const [row] = await withActor(actor, (tx) =>
    tx
      .select({
        ...summaryColumns,
        itemIdentifier: tickets.itemIdentifier,
        itemConditionNotes: tickets.itemConditionNotes,
        problemDescription: tickets.problemDescription,
        version: tickets.version,
        storedFields: tickets.customFields,
        holdReason: tickets.holdReason,
        holdNote: tickets.holdNote,
        assignedTechnicianId: tickets.assignedTechnicianId,
        serviceTypeName: serviceTypes.name,
        itemIdentifierLabel: serviceTypes.itemIdentifierLabel,
        customerId: customers.id,
        customerPhone: customers.phoneE164,
        customerEmail: customers.email,
        customerLanguage: customers.preferredLanguage,
      })
      .from(tickets)
      .innerJoin(workflowStages, eq(workflowStages.id, tickets.stageId))
      .innerJoin(serviceTypes, eq(serviceTypes.id, tickets.serviceTypeId))
      .leftJoin(customers, eq(customers.id, tickets.customerId))
      .leftJoin(memberships, technicianJoin)
      .where(and(eq(tickets.id, id), eq(tickets.businessId, actor.businessId), isNull(tickets.deletedAt))),
  );
  if (!row) throw new NotFoundError();
  assertCan(actor, 'ticket.read', { type: 'ticket', assignedTechnicianId: row.assignedTechnicianId });
  const { storedFields, ...rest } = row;
  return {
    ...rest,
    storedFields: (storedFields ?? {}) as Record<string, FieldValue>,
    customFields: await describeFields(actor, row.serviceTypeId, storedFields),
    items: await listItems(actor, id),
    editWindow: await editWindow(actor, id),
  };
}

export interface TicketField {
  key: string;
  label: string;
  type: FieldDefinition['type'];
  value: FieldValue;
  isPublic: boolean;
}

/** The values a ticket holds, with their labels. A field archived since still shows when it has a value. */
async function describeFields(
  actor: ActorContext,
  serviceTypeId: string,
  stored: unknown,
): Promise<TicketField[]> {
  const values = (stored ?? {}) as Record<string, FieldValue>;
  const definitions = await listFields(actor, serviceTypeId, { includeArchived: true });
  return definitions
    .filter((definition) => Object.hasOwn(values, definition.key) && values[definition.key] !== undefined)
    .map((definition) => ({
      key: definition.key,
      label: definition.label,
      type: definition.type,
      value: values[definition.key]!,
      isPublic: definition.isPublic,
    }));
}

export type TicketDetail = Awaited<ReturnType<typeof getTicket>>;

/** Gives the ticket to a technician, or takes it away (`technicianId: null`). */
export async function assignTechnician(actor: ActorContext, raw: unknown): Promise<void> {
  const input = AssignTechnicianSchema.parse(raw);
  await withActor(actor, async (tx) => {
    await assertCanOnTicket(actor, 'ticket.assign', input.ticketId);
    if (input.technicianId) {
      const technicians = await listTechnicians(actor);
      if (!technicians.some((t) => t.userId === input.technicianId)) {
        throw new ValidationError(undefined, 'QZ_NOT_TECHNICIAN', STRINGS.errors.QZ_NOT_TECHNICIAN);
      }
    }
    const [ticket] = await tx
      .select({
        version: tickets.version,
        closedAt: tickets.closedAt,
        technicianId: tickets.assignedTechnicianId,
      })
      .from(tickets)
      .where(and(eq(tickets.id, input.ticketId), eq(tickets.businessId, actor.businessId)))
      .for('update');
    if (!ticket) throw new NotFoundError();
    if (ticket.version !== input.expectedVersion) {
      throw new ConflictError('QZ_STALE', STRINGS.errors.QZ_STALE);
    }
    if (ticket.closedAt) {
      throw new WorkflowError('QZ_TICKET_CLOSED', undefined, STRINGS.errors.QZ_TICKET_CLOSED);
    }
    if (ticket.technicianId === input.technicianId) return;

    await tx
      .update(tickets)
      .set({ assignedTechnicianId: input.technicianId, version: ticket.version + 1 })
      .where(eq(tickets.id, input.ticketId));
    await recordAssigned(actor, input.ticketId, input.technicianId);
    await audit.record(
      tx,
      actor,
      'ticket.assign',
      'ticket',
      input.ticketId,
      { assignedTechnicianId: ticket.technicianId },
      { assignedTechnicianId: input.technicianId },
    );
    await events.emit(tx, actor, 'ticket.assigned', 'ticket', input.ticketId, {
      ticketId: input.ticketId,
    });
  });
}
