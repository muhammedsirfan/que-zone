import { randomUUID } from 'node:crypto';
import { and, asc, eq, isNull, max } from 'drizzle-orm';
import { z } from 'zod';
import { ticketItems, tickets } from '@/server/db/schema';
import { withActor, type Tx } from '@/server/db/with-actor';
import { ConflictError, NotFoundError, ValidationError, WorkflowError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import * as events from '@/server/services/events';
import { listFields } from '@/server/services/fields';
import { assertCanOnTicket, type ActorContext } from '@/server/services/permissions';
import { editWindow } from '@/server/services/workflow';
import { buildValuesSchema } from '@/shared/schemas/fields';
import {
  AddItemSchema,
  MAX_ITEMS,
  RemoveItemSchema,
  UpdateCustomFieldsSchema,
  UpdateItemSchema,
  type ItemData,
} from '@/shared/schemas/tickets';
import { STRINGS } from '@/shared/strings/en';

export interface TicketItem {
  id: string;
  position: number;
  itemType: string;
  brand: string | null;
  model: string | null;
  identifier: string | null;
  accessories: string[];
  conditionNotes: string | null;
  problem: string | null;
}

const itemColumns = {
  id: ticketItems.id,
  position: ticketItems.position,
  itemType: ticketItems.itemType,
  brand: ticketItems.brand,
  model: ticketItems.model,
  identifier: ticketItems.identifier,
  accessories: ticketItems.accessories,
  conditionNotes: ticketItems.conditionNotes,
  problem: ticketItems.problem,
};

const live = (actor: ActorContext, ticketId: string) =>
  and(
    eq(ticketItems.businessId, actor.businessId),
    eq(ticketItems.ticketId, ticketId),
    isNull(ticketItems.deletedAt),
  );

/** The item columns as stored. `undefined` becomes null so an edit can clear a field. */
const columnsOf = (item: ItemData) => ({
  itemType: item.itemType,
  brand: item.brand ?? null,
  model: item.model ?? null,
  identifier: item.identifier ?? null,
  accessories: item.accessories,
  conditionNotes: item.conditionNotes ?? null,
  problem: item.problem ?? null,
});

export async function listItems(actor: ActorContext, ticketId: string): Promise<TicketItem[]> {
  await assertCanOnTicket(actor, 'ticket.read', ticketId);
  return withActor(actor, (tx) =>
    tx.select(itemColumns).from(ticketItems).where(live(actor, ticketId)).orderBy(asc(ticketItems.position)),
  );
}

/** Used by `createTicket` inside its transaction. */
export async function insertItems(tx: Tx, actor: ActorContext, ticketId: string, items: ItemData[]) {
  await tx.insert(ticketItems).values(
    items.map((item, index) => ({
      ...columnsOf(item),
      businessId: actor.businessId,
      ticketId,
      position: index + 1,
      createdBy: actor.userId,
    })),
  );
}

/**
 * The deprecated `tickets.item_*` columns copy the first live item, and `problem_description` the first
 * live item with a problem (PLAN Q72), so lists, labels and search keep working. A change that leaves no
 * item with a problem is refused (the transaction rolls back). Bumps the ticket version.
 */
async function syncMirror(tx: Tx, actor: ActorContext, ticketId: string, version: number) {
  const items = await tx
    .select(itemColumns)
    .from(ticketItems)
    .where(live(actor, ticketId))
    .orderBy(asc(ticketItems.position));
  const first = items[0];
  if (!first) throw new WorkflowError('QZ_ITEM_LAST', undefined, STRINGS.errors.QZ_ITEM_LAST);
  const problem = items.find((item) => item.problem)?.problem;
  if (!problem) throw new ValidationError(undefined, 'QZ_ITEM_PROBLEM', STRINGS.errors.QZ_ITEM_PROBLEM);
  await tx
    .update(tickets)
    .set({
      itemType: first.itemType,
      itemBrand: first.brand,
      itemModel: first.model,
      itemIdentifier: first.identifier,
      itemConditionNotes: first.conditionNotes,
      problemDescription: problem,
      version: version + 1,
    })
    .where(eq(tickets.id, ticketId));
}

/** Locks the ticket, checks the version and the edit window. Every item or field change starts here. */
async function openForEdit(
  tx: Tx,
  actor: ActorContext,
  input: { ticketId: string; expectedVersion: number },
  need: 'edit' | 'remove',
) {
  await assertCanOnTicket(actor, 'ticket.update', input.ticketId);
  const [ticket] = await tx
    .select({
      version: tickets.version,
      serviceTypeId: tickets.serviceTypeId,
      customFields: tickets.customFields,
    })
    .from(tickets)
    .where(
      and(
        eq(tickets.id, input.ticketId),
        eq(tickets.businessId, actor.businessId),
        isNull(tickets.deletedAt),
      ),
    )
    .for('update');
  if (!ticket) throw new NotFoundError();
  if (ticket.version !== input.expectedVersion) throw new ConflictError('QZ_STALE', STRINGS.errors.QZ_STALE);
  const window = await editWindow(actor, input.ticketId);
  if (!window.edit) throw new WorkflowError('QZ_ITEM_LOCKED', undefined, STRINGS.errors.QZ_ITEM_LOCKED);
  if (need === 'remove' && !window.remove) {
    throw new WorkflowError('QZ_ITEM_NOT_REMOVABLE', undefined, STRINGS.errors.QZ_ITEM_NOT_REMOVABLE);
  }
  return ticket;
}

async function findItem(tx: Tx, actor: ActorContext, ticketId: string, itemId: string) {
  const [item] = await tx
    .select(itemColumns)
    .from(ticketItems)
    .where(and(live(actor, ticketId), eq(ticketItems.id, itemId)));
  if (!item) throw new NotFoundError();
  return item;
}

export async function addItem(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const input = AddItemSchema.parse(raw);
  return withActor(actor, async (tx) => {
    const ticket = await openForEdit(tx, actor, input, 'edit');
    const existing = await tx
      .select({ id: ticketItems.id })
      .from(ticketItems)
      .where(live(actor, input.ticketId));
    if (existing.length >= MAX_ITEMS) {
      throw new ValidationError(undefined, 'QZ_ITEM_LIMIT', STRINGS.errors.QZ_ITEM_LIMIT);
    }
    // Positions are never reused, so a removed item keeps its place in the audit log.
    const [top] = await tx
      .select({ position: max(ticketItems.position) })
      .from(ticketItems)
      .where(and(eq(ticketItems.businessId, actor.businessId), eq(ticketItems.ticketId, input.ticketId)));
    const id = randomUUID();
    await tx.insert(ticketItems).values({
      ...columnsOf(input.item),
      id,
      businessId: actor.businessId,
      ticketId: input.ticketId,
      position: (top?.position ?? 0) + 1,
      createdBy: actor.userId,
    });
    await syncMirror(tx, actor, input.ticketId, ticket.version);
    await audit.record(tx, actor, 'ticket.item_add', 'ticket', input.ticketId, undefined, {
      itemId: id,
      ...columnsOf(input.item),
    });
    await events.emit(tx, actor, 'ticket.updated', 'ticket', input.ticketId, { ticketId: input.ticketId });
    return { id };
  });
}

export async function updateItem(actor: ActorContext, raw: unknown): Promise<void> {
  const input = UpdateItemSchema.parse(raw);
  await withActor(actor, async (tx) => {
    const ticket = await openForEdit(tx, actor, input, 'edit');
    const before = await findItem(tx, actor, input.ticketId, input.itemId);
    const after = columnsOf(input.item);
    await tx.update(ticketItems).set(after).where(eq(ticketItems.id, input.itemId));
    await syncMirror(tx, actor, input.ticketId, ticket.version);
    const { id: _id, position: _position, ...previous } = before;
    await audit.record(
      tx,
      actor,
      'ticket.item_update',
      'ticket',
      input.ticketId,
      {
        itemId: input.itemId,
        ...previous,
      },
      { itemId: input.itemId, ...after },
    );
    await events.emit(tx, actor, 'ticket.updated', 'ticket', input.ticketId, { ticketId: input.ticketId });
  });
}

export async function removeItem(actor: ActorContext, raw: unknown): Promise<void> {
  const input = RemoveItemSchema.parse(raw);
  await withActor(actor, async (tx) => {
    const ticket = await openForEdit(tx, actor, input, 'remove');
    const before = await findItem(tx, actor, input.ticketId, input.itemId);
    const others = await tx
      .select({ id: ticketItems.id })
      .from(ticketItems)
      .where(live(actor, input.ticketId));
    if (others.length <= 1) throw new WorkflowError('QZ_ITEM_LAST', undefined, STRINGS.errors.QZ_ITEM_LAST);
    await tx.update(ticketItems).set({ deletedAt: new Date() }).where(eq(ticketItems.id, input.itemId));
    await syncMirror(tx, actor, input.ticketId, ticket.version);
    await audit.record(tx, actor, 'ticket.item_remove', 'ticket', input.ticketId, {
      itemId: input.itemId,
      itemType: before.itemType,
      position: before.position,
    });
    await events.emit(tx, actor, 'ticket.updated', 'ticket', input.ticketId, { ticketId: input.ticketId });
  });
}

/** Changes the custom field values after intake (PLAN Q57, Q75). Same window as the items. */
export async function updateCustomFields(actor: ActorContext, raw: unknown): Promise<void> {
  const input = UpdateCustomFieldsSchema.parse(raw);
  await withActor(actor, async (tx) => {
    const ticket = await openForEdit(tx, actor, input, 'edit');
    const definitions = await listFields(actor, ticket.serviceTypeId);
    const parsed = buildValuesSchema(definitions).safeParse(input.customFields);
    if (!parsed.success) {
      throw new z.ZodError(
        parsed.error.issues.map((issue) => ({ ...issue, path: ['customFields', ...issue.path] })),
      );
    }
    // Values of archived fields are kept; the form only shows the active ones.
    const stored = (ticket.customFields ?? {}) as Record<string, unknown>;
    const activeKeys = new Set(definitions.map((d) => d.key));
    const kept = Object.fromEntries(Object.entries(stored).filter(([key]) => !activeKeys.has(key)));
    const next = { ...kept, ...parsed.data };
    await tx
      .update(tickets)
      .set({ customFields: next, version: ticket.version + 1 })
      .where(eq(tickets.id, input.ticketId));
    // Keys only: a value may be personal (PLAN Q57).
    const changed = [...activeKeys].filter(
      (key) => JSON.stringify(stored[key]) !== JSON.stringify((next as Record<string, unknown>)[key]),
    );
    await audit.record(tx, actor, 'ticket.fields_update', 'ticket', input.ticketId, undefined, {
      customFieldKeys: changed,
    });
    await events.emit(tx, actor, 'ticket.updated', 'ticket', input.ticketId, { ticketId: input.ticketId });
  });
}
