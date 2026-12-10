import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  unique,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';
import { LABEL_FIELDS } from '../../../shared/domain/enums';
import { businessId } from './business-id';
import { createdAt, createdBy, deletedAt, id, updatedAt } from './columns';
import { customFieldType, ticketResolution, transitionKind } from './enums';

const mm = (name: string) => numeric(name, { precision: 6, scale: 2, mode: 'number' }).notNull();
const textArray = (values: readonly string[]) =>
  sql.raw(`array[${values.map((v) => `'${v}'`).join(',')}]::text[]`);

export const labelPresets = pgTable(
  'label_presets',
  {
    id: id(),
    businessId: businessId(),
    name: text('name').notNull(),
    widthMm: mm('width_mm'),
    heightMm: mm('height_mm'),
    qrSizeMm: mm('qr_size_mm'),
    fields: text('fields').array().notNull(),
    /** `LabelLayoutSchema` (M16); `{}` reads as the defaults. */
    layout: jsonb('layout').notNull().default({}),
    isDefault: boolean('is_default').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    createdBy: createdBy(),
    deletedAt: deletedAt(),
  },
  (t) => [
    unique('label_presets_id_business').on(t.id, t.businessId),
    index('label_presets_business').on(t.businessId),
    // One default label size per business (PLAN Q81).
    uniqueIndex('label_presets_one_default')
      .on(t.businessId)
      .where(sql`${t.isDefault}`),
    check('label_presets_positive', sql`${t.widthMm} > 0 and ${t.heightMm} > 0 and ${t.qrSizeMm} > 0`),
    check('label_presets_qr_fits', sql`${t.qrSizeMm} <= least(${t.widthMm}, ${t.heightMm})`),
    check('label_presets_known_fields', sql`${t.fields} <@ ${textArray(LABEL_FIELDS)}`),
  ],
);

export const serviceTypes = pgTable(
  'service_types',
  {
    id: id(),
    businessId: businessId(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    itemIdentifierLabel: text('item_identifier_label').notNull(),
    labelPresetId: uuid('label_preset_id').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    createdBy: createdBy(),
    deletedAt: deletedAt(),
  },
  (t) => [
    unique('service_types_business_key').on(t.businessId, t.key),
    unique('service_types_id_business').on(t.id, t.businessId),
    index('service_types_preset').on(t.labelPresetId),
    foreignKey({
      name: 'service_types_preset_same_business',
      columns: [t.labelPresetId, t.businessId],
      foreignColumns: [labelPresets.id, labelPresets.businessId],
    }),
  ],
);

export const workflowStages = pgTable(
  'workflow_stages',
  {
    id: id(),
    businessId: businessId(),
    serviceTypeId: uuid('service_type_id').notNull(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    publicLabel: text('public_label').notNull(),
    position: integer('position').notNull(),
    isInitial: boolean('is_initial').notNull().default(false),
    isTerminal: boolean('is_terminal').notNull().default(false),
    closesOnEnter: boolean('closes_on_enter').notNull().default(false),
    closable: boolean('closable').notNull().default(false),
    closeGuards: jsonb('close_guards')
      .$type<{ key: string; params?: Record<string, unknown> }[]>()
      .notNull()
      .default([]),
    allowsHold: boolean('allows_hold').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('workflow_stages_type_key').on(t.serviceTypeId, t.key),
    unique('workflow_stages_id_business').on(t.id, t.businessId),
    unique('workflow_stages_id_type').on(t.id, t.serviceTypeId),
    uniqueIndex('workflow_stages_one_initial')
      .on(t.serviceTypeId)
      .where(sql`is_initial`),
    index('workflow_stages_business').on(t.businessId),
    foreignKey({
      name: 'workflow_stages_type_same_business',
      columns: [t.serviceTypeId, t.businessId],
      foreignColumns: [serviceTypes.id, serviceTypes.businessId],
    }),
  ],
);

export const workflowTransitions = pgTable(
  'workflow_transitions',
  {
    id: id(),
    businessId: businessId(),
    serviceTypeId: uuid('service_type_id').notNull(),
    fromStageId: uuid('from_stage_id').notNull(),
    toStageId: uuid('to_stage_id').notNull(),
    kind: transitionKind('kind').notNull(),
    label: text('label').notNull(),
    allowedRoleKeys: text('allowed_role_keys').array().notNull(),
    guards: jsonb('guards')
      .$type<{ key: string; params?: Record<string, unknown> }[]>()
      .notNull()
      .default([]),
    requiresReason: boolean('requires_reason').notNull().default(false),
    setsResolution: ticketResolution('sets_resolution'),
    allowedWhileOnHold: boolean('allowed_while_on_hold').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('workflow_transitions_edge').on(t.serviceTypeId, t.fromStageId, t.toStageId),
    unique('workflow_transitions_id_business').on(t.id, t.businessId),
    index('workflow_transitions_business').on(t.businessId),
    index('workflow_transitions_from').on(t.fromStageId),
    index('workflow_transitions_to').on(t.toStageId),
    foreignKey({
      name: 'workflow_transitions_type_same_business',
      columns: [t.serviceTypeId, t.businessId],
      foreignColumns: [serviceTypes.id, serviceTypes.businessId],
    }),
    foreignKey({
      name: 'workflow_transitions_from_same_type',
      columns: [t.fromStageId, t.serviceTypeId],
      foreignColumns: [workflowStages.id, workflowStages.serviceTypeId],
    }),
    foreignKey({
      name: 'workflow_transitions_to_same_type',
      columns: [t.toStageId, t.serviceTypeId],
      foreignColumns: [workflowStages.id, workflowStages.serviceTypeId],
    }),
  ],
);

/** Table only; the editing UI is LATER. Values live in tickets.custom_fields. */
export const customFieldDefinitions = pgTable(
  'custom_field_definitions',
  {
    id: id(),
    businessId: businessId(),
    serviceTypeId: uuid('service_type_id'),
    entity: text('entity').notNull().default('ticket'),
    key: text('key').notNull(),
    label: text('label').notNull(),
    type: customFieldType('type').notNull(),
    options: jsonb('options').notNull().default([]),
    isRequired: boolean('is_required').notNull().default(false),
    /** Shown on the customer status page. */
    isPublic: boolean('is_public').notNull().default(false),
    position: integer('position').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
    /** Copied from the business type (Q94, Q99): it may be hidden, never deleted. */
    fromBusinessType: boolean('from_business_type').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('custom_field_definitions_key')
      .on(t.businessId, t.serviceTypeId, t.entity, t.key)
      .nullsNotDistinct(),
    foreignKey({
      name: 'custom_field_definitions_type_same_business',
      columns: [t.serviceTypeId, t.businessId],
      foreignColumns: [serviceTypes.id, serviceTypes.businessId],
    }),
  ],
);
