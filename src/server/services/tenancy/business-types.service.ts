import { and, asc, eq, isNull, max, sql } from 'drizzle-orm';
import {
  businesses,
  businessTypeFields,
  businessTypes,
  customFieldDefinitions,
  platformAuditLog,
} from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { withActor, type Tx } from '@/server/db/with-actor';
import { NotFoundError } from '@/server/lib/errors';
import { logger } from '@/server/lib/logger';
import type { ActorContext } from '@/server/services/permissions';
import { VocabularySchema } from '@/shared/domain/vocabulary';
import {
  BusinessTypeFieldSchema,
  BusinessTypeSchema,
  type BusinessType,
  type BusinessTypeField,
} from '@/shared/schemas/business-types';
import { fieldKeyFromLabel } from '@/shared/schemas/fields';
import type { PlatformContext } from './platform.service';

const typeColumns = {
  id: businessTypes.id,
  key: businessTypes.key,
  name: businessTypes.name,
  description: businessTypes.description,
  vocabulary: businessTypes.vocabulary,
  itemIdentifierLabel: businessTypes.itemIdentifierLabel,
  serviceKey: businessTypes.serviceKey,
  serviceName: businessTypes.serviceName,
  labelWidthMm: businessTypes.labelWidthMm,
  labelHeightMm: businessTypes.labelHeightMm,
  isActive: businessTypes.isActive,
  position: businessTypes.position,
};

const fieldColumns = {
  id: businessTypeFields.id,
  key: businessTypeFields.key,
  label: businessTypeFields.label,
  type: businessTypeFields.type,
  options: businessTypeFields.options,
  isRequired: businessTypeFields.isRequired,
  isPublic: businessTypeFields.isPublic,
  isActive: businessTypeFields.isActive,
  position: businessTypeFields.position,
};

type TypeRow = Omit<BusinessType, 'vocabulary'> & { vocabulary: unknown; serviceKey: string };
type FieldRow = Omit<BusinessTypeField, 'options'> & { options: unknown };

const toType = ({ serviceKey: _serviceKey, ...row }: TypeRow): BusinessType => ({
  ...row,
  vocabulary: VocabularySchema.parse(row.vocabulary ?? {}),
});
const toField = (row: FieldRow): BusinessTypeField => ({
  ...row,
  options: Array.isArray(row.options) ? (row.options as string[]) : [],
});

/** Platform changes go to the platform audit log (Q96). Never `.returning()`. */
async function platformAudit(
  tx: Tx,
  platform: PlatformContext,
  action: string,
  entityId: string,
  before: unknown,
  after: unknown,
) {
  await tx.insert(platformAuditLog).values({
    actorUserId: platform.userId,
    action,
    entityType: 'business_type',
    entityId,
    before: before ?? null,
    after: after ?? null,
  });
}

export interface BusinessTypeSummary extends BusinessType {
  fieldCount: number;
  companyCount: number;
}

/** Every business type, with how many fields and companies it has. Platform owner only. */
export async function listBusinessTypes(_platform: PlatformContext): Promise<BusinessTypeSummary[]> {
  const rows = await withSystem((tx) =>
    tx
      .select({
        ...typeColumns,
        // Table names written out: Drizzle drops the table from a column in a one-table select.
        fieldCount: sql<number>`(select count(*)::int from business_type_fields f where f.business_type_id = business_types.id and f.is_active)`,
        companyCount: sql<number>`(select count(*)::int from businesses b where b.business_type_id = business_types.id)`,
      })
      .from(businessTypes)
      .orderBy(asc(businessTypes.position), asc(businessTypes.name)),
  );
  return rows.map(({ fieldCount, companyCount, ...row }) => ({ ...toType(row), fieldCount, companyCount }));
}

/** One business type and all its fields, switched-off ones included. */
export async function getBusinessType(
  _platform: PlatformContext,
  id: string,
): Promise<{ type: BusinessType; fields: BusinessTypeField[] }> {
  return withSystem(async (tx) => {
    const [row] = await tx.select(typeColumns).from(businessTypes).where(eq(businessTypes.id, id));
    if (!row) throw new NotFoundError();
    const fields = await tx
      .select(fieldColumns)
      .from(businessTypeFields)
      .where(eq(businessTypeFields.businessTypeId, id))
      .orderBy(asc(businessTypeFields.position), asc(businessTypeFields.label));
    return { type: toType(row), fields: fields.map(toField) };
  });
}

/**
 * Adds a business type, or changes one when `id` is given. Applies to companies created afterwards only
 * (Q92): existing companies keep their own copy.
 */
export async function saveBusinessType(platform: PlatformContext, raw: unknown): Promise<{ id: string }> {
  const { id, ...input } = BusinessTypeSchema.parse(raw);
  return withSystem(async (tx) => {
    if (id) {
      const [before] = await tx.select(typeColumns).from(businessTypes).where(eq(businessTypes.id, id));
      if (!before) throw new NotFoundError();
      await tx.update(businessTypes).set(input).where(eq(businessTypes.id, id));
      await platformAudit(tx, platform, 'business_type.update', id, before, input);
      return { id };
    }
    const existing = await tx.select({ key: businessTypes.key }).from(businessTypes);
    const taken = new Set(existing.map((row) => row.key));
    const base = fieldKeyFromLabel(input.name, new Set()).slice(0, 30);
    const key = fieldKeyFromLabel(/^[a-z]/.test(base) ? base : `type_${base}`, taken);
    const [highest] = await tx.select({ last: max(businessTypes.position) }).from(businessTypes);
    const [row] = await tx
      .insert(businessTypes)
      .values({
        ...input,
        key,
        serviceKey: fieldKeyFromLabel(input.serviceName, new Set()),
        position: (highest?.last ?? 0) + 1,
      })
      .returning({ id: businessTypes.id });
    if (!row) throw new Error('Insert returned no row');
    await platformAudit(tx, platform, 'business_type.create', row.id, undefined, { key, ...input });
    logger.info('business type created', { businessTypeId: row.id, key });
    return row;
  });
}

export async function setBusinessTypeActive(
  platform: PlatformContext,
  id: string,
  isActive: boolean,
): Promise<void> {
  await withSystem(async (tx) => {
    const [row] = await tx
      .update(businessTypes)
      .set({ isActive })
      .where(eq(businessTypes.id, id))
      .returning({ id: businessTypes.id });
    if (!row) throw new NotFoundError();
    await platformAudit(
      tx,
      platform,
      isActive ? 'business_type.restore' : 'business_type.archive',
      id,
      undefined,
      {
        isActive,
      },
    );
  });
}

/** Adds a field to a business type, or changes one when `id` is given. The key never changes. */
export async function saveBusinessTypeField(
  platform: PlatformContext,
  raw: unknown,
): Promise<{ id: string }> {
  const { id, businessTypeId, ...input } = BusinessTypeFieldSchema.parse(raw);
  const values = { ...input, options: input.type === 'select' ? input.options : [] };
  return withSystem(async (tx) => {
    const [type] = await tx
      .select({ id: businessTypes.id })
      .from(businessTypes)
      .where(eq(businessTypes.id, businessTypeId));
    if (!type) throw new NotFoundError();
    if (id) {
      const where = and(eq(businessTypeFields.id, id), eq(businessTypeFields.businessTypeId, businessTypeId));
      const [before] = await tx.select(fieldColumns).from(businessTypeFields).where(where);
      if (!before) throw new NotFoundError();
      // The type is fixed: a stored value would no longer match.
      await tx
        .update(businessTypeFields)
        .set({ ...values, type: before.type })
        .where(where);
      await platformAudit(tx, platform, 'business_type.field_update', businessTypeId, before, values);
      return { id };
    }
    const taken = await tx
      .select({ key: businessTypeFields.key, position: businessTypeFields.position })
      .from(businessTypeFields)
      .where(eq(businessTypeFields.businessTypeId, businessTypeId));
    const key = fieldKeyFromLabel(input.label, new Set(taken.map((row) => row.key)));
    const position = Math.max(0, ...taken.map((row) => row.position)) + 1;
    const [row] = await tx
      .insert(businessTypeFields)
      .values({ ...values, businessTypeId, key, position })
      .returning({ id: businessTypeFields.id });
    if (!row) throw new Error('Insert returned no row');
    await platformAudit(tx, platform, 'business_type.field_create', businessTypeId, undefined, {
      key,
      ...values,
    });
    return row;
  });
}

/** Switches a type field off (new companies do not get it) or back on. */
export async function setBusinessTypeFieldActive(
  platform: PlatformContext,
  fieldId: string,
  isActive: boolean,
): Promise<void> {
  await withSystem(async (tx) => {
    const [row] = await tx
      .update(businessTypeFields)
      .set({ isActive })
      .where(eq(businessTypeFields.id, fieldId))
      .returning({ businessTypeId: businessTypeFields.businessTypeId, key: businessTypeFields.key });
    if (!row) throw new NotFoundError();
    await platformAudit(tx, platform, 'business_type.field_active', row.businessTypeId, undefined, {
      key: row.key,
      isActive,
    });
  });
}

/** Moves a type field one place up or down. */
export async function moveBusinessTypeField(
  platform: PlatformContext,
  fieldId: string,
  direction: 'up' | 'down',
): Promise<void> {
  await withSystem(async (tx) => {
    const [field] = await tx
      .select({ businessTypeId: businessTypeFields.businessTypeId })
      .from(businessTypeFields)
      .where(eq(businessTypeFields.id, fieldId));
    if (!field) throw new NotFoundError();
    const list = await tx
      .select({ id: businessTypeFields.id })
      .from(businessTypeFields)
      .where(eq(businessTypeFields.businessTypeId, field.businessTypeId))
      .orderBy(asc(businessTypeFields.position), asc(businessTypeFields.label));
    const at = list.findIndex((row) => row.id === fieldId);
    const to = direction === 'up' ? at - 1 : at + 1;
    if (to < 0 || to >= list.length) return;
    [list[at], list[to]] = [list[to]!, list[at]!];
    for (const [index, row] of list.entries()) {
      await tx
        .update(businessTypeFields)
        .set({ position: index + 1 })
        .where(eq(businessTypeFields.id, row.id));
    }
    await platformAudit(tx, platform, 'business_type.field_move', field.businessTypeId, undefined, {
      fieldId,
      direction,
    });
  });
}

/**
 * Adds the type's switched-on fields that a company of this type does not have yet (Q93). Matches on the
 * key; nothing is changed or removed, so a company's own edits survive.
 */
export async function copyFieldsToCompanies(
  platform: PlatformContext,
  businessTypeId: string,
): Promise<{ companies: number; added: number }> {
  return withSystem(async (tx) => {
    const fields = await tx
      .select(fieldColumns)
      .from(businessTypeFields)
      .where(
        and(eq(businessTypeFields.businessTypeId, businessTypeId), eq(businessTypeFields.isActive, true)),
      )
      .orderBy(asc(businessTypeFields.position));
    const companies = await tx
      .select({ id: businesses.id })
      .from(businesses)
      .where(and(eq(businesses.businessTypeId, businessTypeId), isNull(businesses.deletedAt)));
    let added = 0;
    for (const company of companies) {
      added += await addMissingTypeFields(tx, company.id, fields.map(toField));
    }
    await platformAudit(tx, platform, 'business_type.copy_fields', businessTypeId, undefined, {
      companies: companies.length,
      added,
    });
    return { companies: companies.length, added };
  });
}

/** Inserts the type fields whose key the company does not use yet. Returns how many were added. */
export async function addMissingTypeFields(
  tx: Tx,
  businessId: string,
  fields: Pick<BusinessTypeField, 'key' | 'label' | 'type' | 'options' | 'isRequired' | 'isPublic'>[],
  serviceTypeId: string | null = null,
): Promise<number> {
  const existing = await tx
    .select({ key: customFieldDefinitions.key, position: customFieldDefinitions.position })
    .from(customFieldDefinitions)
    .where(eq(customFieldDefinitions.businessId, businessId));
  const taken = new Set(existing.map((row) => row.key));
  let position = Math.max(0, ...existing.map((row) => row.position));
  const missing = fields.filter((field) => !taken.has(field.key));
  if (missing.length === 0) return 0;
  await tx.insert(customFieldDefinitions).values(
    missing.map((field) => ({
      businessId,
      serviceTypeId,
      entity: 'ticket',
      key: field.key,
      label: field.label,
      type: field.type,
      options: field.options,
      isRequired: field.isRequired,
      isPublic: field.isPublic,
      position: ++position,
      fromBusinessType: true,
    })),
  );
  return missing.length;
}

export interface ProvisioningType {
  id: string;
  vocabulary: unknown;
  itemIdentifierLabel: string;
  serviceKey: string;
  serviceName: string;
  labelWidthMm: number;
  labelHeightMm: number;
  fields: BusinessTypeField[];
}

/** Reads a business type for provisioning, inside the caller's transaction. */
export async function loadTypeForProvisioning(tx: Tx, key: string): Promise<ProvisioningType> {
  const [row] = await tx.select(typeColumns).from(businessTypes).where(eq(businessTypes.key, key));
  if (!row) throw new NotFoundError();
  const fields = await tx
    .select(fieldColumns)
    .from(businessTypeFields)
    .where(and(eq(businessTypeFields.businessTypeId, row.id), eq(businessTypeFields.isActive, true)))
    .orderBy(asc(businessTypeFields.position));
  return { ...row, fields: fields.map(toField) };
}

/** The key of an active business type, for the create-company form. */
export async function activeTypeKey(id: string): Promise<string> {
  const [row] = await withSystem((tx) =>
    tx
      .select({ key: businessTypes.key })
      .from(businessTypes)
      .where(and(eq(businessTypes.id, id), eq(businessTypes.isActive, true))),
  );
  if (!row) throw new NotFoundError();
  return row.key;
}

/** Active business types for a company admin ("add a service type" starts from one). Read through RLS. */
export async function listTypesForCompany(
  actor: ActorContext,
): Promise<{ id: string; name: string; serviceName: string; itemIdentifierLabel: string }[]> {
  return withActor(actor, (tx) =>
    tx
      .select({
        id: businessTypes.id,
        name: businessTypes.name,
        serviceName: businessTypes.serviceName,
        itemIdentifierLabel: businessTypes.itemIdentifierLabel,
      })
      .from(businessTypes)
      .where(eq(businessTypes.isActive, true))
      .orderBy(asc(businessTypes.position)),
  );
}

/** Active fields of one business type, read through RLS (for "add a service type"). */
export async function listTypeFieldsForCompany(tx: Tx, businessTypeId: string): Promise<BusinessTypeField[]> {
  const rows = await tx
    .select(fieldColumns)
    .from(businessTypeFields)
    .where(and(eq(businessTypeFields.businessTypeId, businessTypeId), eq(businessTypeFields.isActive, true)))
    .orderBy(asc(businessTypeFields.position));
  return rows.map(toField);
}
