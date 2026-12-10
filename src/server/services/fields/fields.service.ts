import { and, asc, eq, max } from 'drizzle-orm';
import { customFieldDefinitions, serviceTypes } from '@/server/db/schema';
import { withActor, type Tx } from '@/server/db/with-actor';
import { ForbiddenError, NotFoundError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import { assertCan, scopeOf, type ActorContext } from '@/server/services/permissions';
import {
  FieldDefinitionSchema,
  FieldUpdateSchema,
  fieldKeyFromLabel,
  type FieldDefinition,
} from '@/shared/schemas/fields';

const columns = {
  id: customFieldDefinitions.id,
  key: customFieldDefinitions.key,
  label: customFieldDefinitions.label,
  type: customFieldDefinitions.type,
  options: customFieldDefinitions.options,
  isRequired: customFieldDefinitions.isRequired,
  isPublic: customFieldDefinitions.isPublic,
  isActive: customFieldDefinitions.isActive,
  position: customFieldDefinitions.position,
  serviceTypeId: customFieldDefinitions.serviceTypeId,
  fromBusinessType: customFieldDefinitions.fromBusinessType,
};

type Row = Omit<FieldDefinition, 'options'> & { options: unknown };

const toDefinition = (row: Row): FieldDefinition => ({
  ...row,
  options: Array.isArray(row.options) ? (row.options as string[]) : [],
});

const owned = (actor: ActorContext, id: string) =>
  and(
    eq(customFieldDefinitions.id, id),
    eq(customFieldDefinitions.businessId, actor.businessId),
    eq(customFieldDefinitions.entity, 'ticket'),
  );

async function findOwned(tx: Tx, actor: ActorContext, id: string): Promise<FieldDefinition> {
  const [row] = await tx.select(columns).from(customFieldDefinitions).where(owned(actor, id));
  if (!row) throw new NotFoundError();
  return toDefinition(row);
}

/**
 * The fields to ask for a service type: the ones for that type and the ones for every type, in order.
 * Archived fields are left out unless asked for (an old ticket may still hold a value for one).
 */
export async function listFields(
  actor: ActorContext,
  serviceTypeId: string,
  options: { includeArchived?: boolean } = {},
): Promise<FieldDefinition[]> {
  if (!scopeOf(actor, 'ticket.read') && !scopeOf(actor, 'ticket.create')) throw new ForbiddenError();
  const rows = await withActor(actor, (tx) =>
    tx
      .select(columns)
      .from(customFieldDefinitions)
      .where(
        and(
          eq(customFieldDefinitions.businessId, actor.businessId),
          eq(customFieldDefinitions.entity, 'ticket'),
        ),
      )
      .orderBy(asc(customFieldDefinitions.position), asc(customFieldDefinitions.label)),
  );
  return rows
    .filter((row) => row.serviceTypeId === null || row.serviceTypeId === serviceTypeId)
    .filter((row) => options.includeArchived || row.isActive)
    .map(toDefinition);
}

/** Every field of the business, archived ones included: for the admin screen. */
export async function listAllFields(actor: ActorContext): Promise<FieldDefinition[]> {
  assertCan(actor, 'workflow.manage');
  const rows = await withActor(actor, (tx) =>
    tx
      .select(columns)
      .from(customFieldDefinitions)
      .where(
        and(
          eq(customFieldDefinitions.businessId, actor.businessId),
          eq(customFieldDefinitions.entity, 'ticket'),
        ),
      )
      .orderBy(asc(customFieldDefinitions.position), asc(customFieldDefinitions.label)),
  );
  return rows.map(toDefinition);
}

export async function createField(actor: ActorContext, raw: unknown): Promise<FieldDefinition> {
  const input = FieldDefinitionSchema.parse(raw);
  assertCan(actor, 'workflow.manage');
  return withActor(actor, async (tx) => {
    if (input.serviceTypeId) {
      const [type] = await tx
        .select({ id: serviceTypes.id })
        .from(serviceTypes)
        .where(and(eq(serviceTypes.id, input.serviceTypeId), eq(serviceTypes.businessId, actor.businessId)));
      if (!type) throw new NotFoundError();
    }
    // Keys are unique across the business, so a type-specific field never collides with a general one.
    const existing = await tx
      .select({ key: customFieldDefinitions.key })
      .from(customFieldDefinitions)
      .where(eq(customFieldDefinitions.businessId, actor.businessId));
    const key = fieldKeyFromLabel(input.label, new Set(existing.map((row) => row.key)));
    const [highest] = await tx
      .select({ last: max(customFieldDefinitions.position) })
      .from(customFieldDefinitions)
      .where(eq(customFieldDefinitions.businessId, actor.businessId));
    const [row] = await tx
      .insert(customFieldDefinitions)
      .values({
        businessId: actor.businessId,
        serviceTypeId: input.serviceTypeId ?? null,
        entity: 'ticket',
        key,
        label: input.label,
        type: input.type,
        options: input.type === 'select' ? input.options : [],
        isRequired: input.isRequired,
        isPublic: input.isPublic,
        position: (highest?.last ?? 0) + 1,
      })
      .returning(columns);
    if (!row) throw new Error('Insert returned no row');
    await audit.record(tx, actor, 'custom_field.create', 'custom_field', row.id, undefined, {
      key,
      label: input.label,
      type: input.type,
    });
    return toDefinition(row);
  });
}

export async function updateField(actor: ActorContext, id: string, raw: unknown): Promise<FieldDefinition> {
  const input = FieldUpdateSchema.parse(raw);
  assertCan(actor, 'workflow.manage');
  return withActor(actor, async (tx) => {
    const before = await findOwned(tx, actor, id);
    if (before.type === 'select' && input.options.length === 0) {
      throw new NotFoundError('QZ_VALIDATION');
    }
    const [row] = await tx
      .update(customFieldDefinitions)
      .set({
        label: input.label,
        options: before.type === 'select' ? input.options : [],
        isRequired: input.isRequired,
        isPublic: input.isPublic,
      })
      .where(owned(actor, id))
      .returning(columns);
    if (!row) throw new NotFoundError();
    await audit.record(tx, actor, 'custom_field.update', 'custom_field', id, undefined, {
      key: before.key,
      label: input.label,
    });
    return toDefinition(row);
  });
}

async function setActive(actor: ActorContext, id: string, isActive: boolean): Promise<void> {
  assertCan(actor, 'workflow.manage');
  await withActor(actor, async (tx) => {
    const [row] = await tx
      .update(customFieldDefinitions)
      .set({ isActive })
      .where(owned(actor, id))
      .returning({ key: customFieldDefinitions.key });
    if (!row) throw new NotFoundError();
    await audit.record(
      tx,
      actor,
      isActive ? 'custom_field.restore' : 'custom_field.archive',
      'custom_field',
      id,
      undefined,
      { key: row.key },
    );
  });
}

export const archiveField = (actor: ActorContext, id: string) => setActive(actor, id, false);
export const restoreField = (actor: ActorContext, id: string) => setActive(actor, id, true);
