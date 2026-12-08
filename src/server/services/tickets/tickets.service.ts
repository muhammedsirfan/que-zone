import { and, desc, eq, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { customers, memberships, serviceTypes, tickets, workflowStages } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { ForbiddenError, NotFoundError, ValidationError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import { createCustomer, getCustomer } from '@/server/services/customers';
import * as events from '@/server/services/events';
import { assertCan, scopeOf, type ActorContext } from '@/server/services/permissions';
import { getBusiness, nextTicketNumber } from '@/server/services/tenancy';
import { listTechnicians } from '@/server/services/users';
import { initialStageId, recordCreated } from '@/server/services/workflow';
import { IntakeSchema } from '@/shared/schemas/tickets';
import { STRINGS } from '@/shared/strings/en';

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
  return withActor(actor, async (tx) => {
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
    const customer = input.customerId
      ? await getCustomer(actor, input.customerId)
      : await createCustomer(actor, {
          fullName: input.fullName,
          phone: input.phone,
          email: input.email,
          preferredLanguage: input.preferredLanguage,
          recordingConsent: input.recordingConsent,
        });

    const business = await getBusiness(actor);
    const stageId = await initialStageId(actor, input.serviceTypeId);
    const details = {
      serviceTypeId: input.serviceTypeId,
      priority: input.priority,
      itemType: input.itemType,
      itemBrand: input.itemBrand,
      itemModel: input.itemModel,
      itemIdentifier: input.itemIdentifier,
      itemConditionNotes: input.itemConditionNotes,
      problemDescription: input.problemDescription,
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
      })
      .returning({ id: tickets.id, ticketNumber: tickets.ticketNumber });
    if (!row) throw new Error('Insert returned no row');

    await recordCreated(actor, row.id, stageId);
    await audit.record(tx, actor, 'ticket.create', 'ticket', row.id, undefined, {
      ...details,
      ticketNumber: row.ticketNumber,
    });
    await events.emit(tx, actor, 'ticket.created', 'ticket', row.id, {
      ticketId: row.id,
      serviceTypeId: input.serviceTypeId,
    });
    return row;
  });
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
  stageName: workflowStages.name,
  customerName: customers.fullName,
  technicianName: memberships.displayName,
};

const technicianJoin = and(
  eq(memberships.userId, tickets.assignedTechnicianId),
  eq(memberships.businessId, tickets.businessId),
);

export async function listTickets(actor: ActorContext, options: { customerId?: string } = {}) {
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
  return row;
}

export type TicketDetail = Awaited<ReturnType<typeof getTicket>>;
