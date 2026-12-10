import { and, eq, isNull, max, sql } from 'drizzle-orm';
import {
  businesses,
  customFieldDefinitions,
  labelPresets,
  rolePermissions,
  roles,
  serviceTypes,
  tickets,
  workflowStages,
  workflowTransitions,
} from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { withActor, type Tx } from '@/server/db/with-actor';
import { BRAND_BUCKET, getStorage } from '@/server/services/storage';
import { ConflictError, NotFoundError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import * as events from '@/server/services/events';
import { assertCan, type ActorContext } from '@/server/services/permissions';
import { brandColour } from '@/shared/domain/colour';
import type { Vocabulary } from '@/shared/domain/vocabulary';
import { formatTicketNumber } from '@/shared/domain/ticket-number';
import type { PermissionKey, Scope } from '@/shared/permissions/keys';
import { STRINGS } from '@/shared/strings/en';
import { fieldKeyFromLabel } from '@/shared/schemas/fields';
import {
  AddServiceTypeSchema,
  BrandingSchema,
  BusinessSettingsSchema,
  FeatureFlagsSchema,
  ProvisionBusinessSchema,
  ServiceTypeSchema,
  SettingsFormSchema,
  type ProvisionBusinessInput,
} from '@/shared/schemas/tenancy';
import { VocabularySchema } from '@/shared/domain/vocabulary';
import type { TemplateKey } from '@/shared/domain/enums';
import { DEFAULT_LABEL_PRESETS, DEFAULT_SERVICE_TYPES } from './defaults/labels';
import { TEMPLATES } from './defaults/templates';
import { DEFAULT_ROLE_PERMISSIONS, DEFAULT_ROLES } from './defaults/roles';
import { DEFAULT_STAGES, DEFAULT_TRANSITIONS } from './defaults/workflow';

function one<T>(rows: T[]): T {
  const [row] = rows;
  if (!row) throw new Error('Insert returned no row');
  return row;
}

async function copyRoles(tx: Tx, businessId: string) {
  const created = await tx
    .insert(roles)
    .values(DEFAULT_ROLES.map((r) => ({ businessId, key: r.key, name: r.name, isSystem: true })))
    .returning({ id: roles.id, key: roles.key });

  await tx.insert(rolePermissions).values(
    created.flatMap((role) =>
      Object.entries(DEFAULT_ROLE_PERMISSIONS[role.key as keyof typeof DEFAULT_ROLE_PERMISSIONS]).map(
        ([permissionKey, scope]) => ({
          businessId,
          roleId: role.id,
          permissionKey: permissionKey as PermissionKey,
          scope: scope as Scope,
        }),
      ),
    ),
  );
}

async function copyServiceTypes(tx: Tx, businessId: string, template?: TemplateKey) {
  const types = template ? TEMPLATES[template].serviceTypes : DEFAULT_SERVICE_TYPES;
  // Only the label sizes this kind of business uses: a laptop shop gets no vehicle-sized label.
  // The admin can add other sizes later. The first one is the default.
  const used = new Set<string>(types.map((t) => t.presetRef));
  const presetIds = new Map<string, string>();
  for (const { ref, fields, ...preset } of DEFAULT_LABEL_PRESETS.filter((p) => used.has(p.ref))) {
    const row = one(
      await tx
        .insert(labelPresets)
        .values({ ...preset, isDefault: presetIds.size === 0, fields: [...fields], businessId })
        .returning({ id: labelPresets.id }),
    );
    presetIds.set(ref, row.id);
  }

  for (const { presetRef, fields, ...type } of types.map((t) => ({ fields: [], ...t }))) {
    const serviceType = one(
      await tx
        .insert(serviceTypes)
        .values({ ...type, businessId, labelPresetId: presetIds.get(presetRef)! })
        .returning({ id: serviceTypes.id }),
    );
    await copyWorkflow(tx, businessId, serviceType.id);
    if (fields.length > 0) {
      await tx.insert(customFieldDefinitions).values(
        fields.map((field, index) => ({
          ...field,
          options: field.options ?? [],
          position: index + 1,
          businessId,
          serviceTypeId: serviceType.id,
        })),
      );
    }
  }
}

export async function copyWorkflow(tx: Tx, businessId: string, serviceTypeId: string) {
  const stages = await tx
    .insert(workflowStages)
    .values(DEFAULT_STAGES.map((s, index) => ({ ...s, businessId, serviceTypeId, position: index + 1 })))
    .returning({ id: workflowStages.id, key: workflowStages.key });
  const stageId = new Map(stages.map((s) => [s.key, s.id]));

  await tx.insert(workflowTransitions).values(
    DEFAULT_TRANSITIONS.map(({ from, to, roles: allowedRoleKeys, ...rest }) => ({
      ...rest,
      allowedRoleKeys,
      businessId,
      serviceTypeId,
      fromStageId: stageId.get(from)!,
      toStageId: stageId.get(to)!,
    })),
  );
}

/** Creates a tenant and copies the product defaults into it, inside the caller's transaction. */
export async function provisionInTx(tx: Tx, input: ProvisionBusinessInput): Promise<{ businessId: string }> {
  const { template, ...data } = ProvisionBusinessSchema.parse(input);
  // A template's words go into the business's settings; without one the settings start empty.
  const settings = template
    ? { vocabulary: VocabularySchema.parse(TEMPLATES[template].vocabulary) }
    : undefined;
  const business = one(
    await tx
      .insert(businesses)
      .values({ ...data, settings })
      .returning({ id: businesses.id }),
  );
  await copyRoles(tx, business.id);
  await copyServiceTypes(tx, business.id, template);
  return { businessId: business.id };
}

/** Creates a tenant and copies the product defaults into it. System only: no actor exists yet. */
export async function provisionBusiness(input: ProvisionBusinessInput): Promise<{ businessId: string }> {
  return withSystem((tx) => provisionInTx(tx, input));
}

export interface Business {
  id: string;
  name: string;
  ticketPrefix: string;
  timezone: string;
  currency: string;
  defaultCountry: string;
  settings: ReturnType<typeof BusinessSettingsSchema.parse>;
  featureFlags: ReturnType<typeof FeatureFlagsSchema.parse>;
}

export async function getBusiness(actor: ActorContext): Promise<Business> {
  const [row] = await withActor(actor, (tx) =>
    tx.select().from(businesses).where(eq(businesses.id, actor.businessId)),
  );
  if (!row) throw new NotFoundError();
  return {
    id: row.id,
    name: row.name,
    ticketPrefix: row.ticketPrefix,
    timezone: row.timezone,
    currency: row.currency,
    defaultCountry: row.defaultCountry,
    settings: BusinessSettingsSchema.parse(row.settings),
    featureFlags: FeatureFlagsSchema.parse(row.featureFlags),
  };
}

/** Must run inside the transaction that inserts the ticket. */
export async function nextTicketNumber(
  tx: Tx,
  prefix: string,
): Promise<{ seq: number; ticketNumber: string }> {
  const [row] = [...(await tx.execute(sql`select app.next_ticket_seq() as seq`))];
  const seq = Number(row?.seq);
  return { seq, ticketNumber: formatTicketNumber(prefix, seq) };
}

export interface Branding {
  name: string;
  logoUrl: string | null;
  color: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  website: string | null;
}

/**
 * The only source of a business's name, logo, colour and contact details. Privileged, because the
 * customer status page has no signed-in user. Holds nothing private.
 */
export async function getBranding(businessId: string): Promise<Branding> {
  const [row] = await withSystem((tx) =>
    tx
      .select({ name: businesses.name, branding: businesses.branding })
      .from(businesses)
      .where(eq(businesses.id, businessId)),
  );
  if (!row) throw new NotFoundError();
  return toBranding(row.name, row.branding);
}

/** For the branded sign-in page `/w/{slug}`: name, logo and colour only. Null for an unknown slug. */
export async function getPublicBrandingBySlug(
  slug: string,
): Promise<Pick<Branding, 'name' | 'logoUrl' | 'color'> | null> {
  if (!/^[a-z0-9-]{1,64}$/.test(slug)) return null;
  const [row] = await withSystem((tx) =>
    tx
      .select({ name: businesses.name, branding: businesses.branding })
      .from(businesses)
      .where(and(eq(businesses.slug, slug), isNull(businesses.deletedAt))),
  );
  if (!row) return null;
  const { name, logoUrl, color } = toBranding(row.name, row.branding);
  return { name, logoUrl, color };
}

/** One place that turns stored branding into what screens, labels and emails show. */
export function toBranding(businessName: string, stored: unknown): Branding {
  const { displayName, logoUrl, logoPath, colors, contact } = BrandingSchema.parse(stored);
  return {
    name: displayName ?? businessName,
    logoUrl: logoPath ? getStorage().publicUrl(BRAND_BUCKET, logoPath) : (logoUrl ?? null),
    color: brandColour(colors.primary),
    phone: contact.phone ?? null,
    email: contact.email ?? null,
    address: contact.address ?? null,
    website: contact.website ?? null,
  };
}

export interface ServiceTypeSettings {
  id: string;
  isActive: boolean;
  name: string;
  itemIdentifierLabel: string;
  labelPresetId: string;
}

export async function listServiceTypeSettings(actor: ActorContext): Promise<ServiceTypeSettings[]> {
  assertCan(actor, 'service_type.manage');
  return withActor(actor, (tx) =>
    tx
      .select({
        id: serviceTypes.id,
        isActive: serviceTypes.isActive,
        name: serviceTypes.name,
        itemIdentifierLabel: serviceTypes.itemIdentifierLabel,
        labelPresetId: serviceTypes.labelPresetId,
      })
      .from(serviceTypes)
      .where(and(eq(serviceTypes.businessId, actor.businessId), isNull(serviceTypes.deletedAt)))
      .orderBy(serviceTypes.key),
  );
}

export async function updateServiceType(actor: ActorContext, raw: unknown): Promise<void> {
  const { id, ...values } = ServiceTypeSchema.parse(raw);
  assertCan(actor, 'service_type.manage');
  await withActor(actor, async (tx) => {
    const where = and(eq(serviceTypes.id, id), eq(serviceTypes.businessId, actor.businessId));
    const [before] = await tx
      .select({ name: serviceTypes.name, itemIdentifierLabel: serviceTypes.itemIdentifierLabel })
      .from(serviceTypes)
      .where(where);
    if (!before) throw new NotFoundError();
    await tx.update(serviceTypes).set(values).where(where);
    await audit.record(tx, actor, 'service_type.update', 'service_type', id, before, values);
  });
}

/**
 * Adds a service type with the default steps (and, from a template type, its custom fields). Needs both
 * `service_type.manage` and `workflow.manage`: it creates workflow rows.
 */
export async function addServiceType(actor: ActorContext, raw: unknown): Promise<{ id: string }> {
  const input = AddServiceTypeSchema.parse(raw);
  assertCan(actor, 'service_type.manage');
  assertCan(actor, 'workflow.manage');
  return withActor(actor, async (tx) => {
    const [preset] = await tx
      .select({ id: labelPresets.id })
      .from(labelPresets)
      .where(
        and(
          eq(labelPresets.id, input.labelPresetId),
          eq(labelPresets.businessId, actor.businessId),
          isNull(labelPresets.deletedAt),
        ),
      );
    if (!preset) throw new NotFoundError();
    const templateType = input.fromTemplate
      ? TEMPLATES[input.fromTemplate.template].serviceTypes.find((t) => t.key === input.fromTemplate!.typeKey)
      : undefined;
    if (input.fromTemplate && !templateType) throw new NotFoundError();

    const takenKeys = await tx
      .select({ key: serviceTypes.key })
      .from(serviceTypes)
      .where(eq(serviceTypes.businessId, actor.businessId));
    const key = fieldKeyFromLabel(input.name, new Set(takenKeys.map((row) => row.key)));
    const created = one(
      await tx
        .insert(serviceTypes)
        .values({
          businessId: actor.businessId,
          key,
          name: input.name,
          itemIdentifierLabel: input.itemIdentifierLabel,
          labelPresetId: input.labelPresetId,
          createdBy: actor.userId,
        })
        .returning({ id: serviceTypes.id }),
    );
    await copyWorkflow(tx, actor.businessId, created.id);

    if (templateType && templateType.fields.length > 0) {
      const taken = new Set(
        (
          await tx
            .select({ key: customFieldDefinitions.key })
            .from(customFieldDefinitions)
            .where(eq(customFieldDefinitions.businessId, actor.businessId))
        ).map((row) => row.key),
      );
      const [highest] = await tx
        .select({ last: max(customFieldDefinitions.position) })
        .from(customFieldDefinitions)
        .where(eq(customFieldDefinitions.businessId, actor.businessId));
      let position = highest?.last ?? 0;
      const values = templateType.fields.map((field) => {
        const fieldKey = fieldKeyFromLabel(field.label, taken);
        taken.add(fieldKey);
        return {
          businessId: actor.businessId,
          serviceTypeId: created.id,
          key: fieldKey,
          label: field.label,
          type: field.type,
          options: field.options ?? [],
          isRequired: field.isRequired ?? false,
          isPublic: field.isPublic ?? false,
          position: ++position,
        };
      });
      await tx.insert(customFieldDefinitions).values(values);
    }
    await audit.record(tx, actor, 'service_type.create', 'service_type', created.id, undefined, {
      key,
      name: input.name,
    });
    return created;
  });
}

async function setServiceTypeActive(actor: ActorContext, id: string, isActive: boolean): Promise<void> {
  assertCan(actor, 'service_type.manage');
  await withActor(actor, async (tx) => {
    const where = and(eq(serviceTypes.id, id), eq(serviceTypes.businessId, actor.businessId));
    const [row] = await tx.select({ key: serviceTypes.key }).from(serviceTypes).where(where).for('update');
    if (!row) throw new NotFoundError();
    if (!isActive) {
      const active = await tx
        .select({ id: serviceTypes.id })
        .from(serviceTypes)
        .where(and(eq(serviceTypes.businessId, actor.businessId), eq(serviceTypes.isActive, true)));
      if (active.length <= 1 && active.some((a) => a.id === id)) {
        throw new ConflictError('QZ_LAST_SERVICE_TYPE', STRINGS.errors.QZ_LAST_SERVICE_TYPE);
      }
    }
    await tx.update(serviceTypes).set({ isActive }).where(where);
    await audit.record(
      tx,
      actor,
      isActive ? 'service_type.restore' : 'service_type.archive',
      'service_type',
      id,
      undefined,
      { key: row.key },
    );
  });
}

export const archiveServiceType = (actor: ActorContext, id: string) => setServiceTypeActive(actor, id, false);
export const restoreServiceType = (actor: ActorContext, id: string) => setServiceTypeActive(actor, id, true);

/** What the settings screen shows and saves. Empty text means "not given". */
export interface SettingsForm {
  name: string;
  timezone: string;
  currency: string;
  defaultCountry: string;
  ticketPrefix: string;
  /** The prefix is part of every ticket number, so it is fixed after the first ticket. */
  prefixLocked: boolean;
  displayName: string;
  logoUrl: string;
  color: string;
  phone: string;
  email: string;
  address: string;
  website: string;
  customerStatusPage: boolean;
  showItemSummary: boolean;
  showExpectedDate: boolean;
  photoUpload: boolean;
  maxPerTicket: number;
  /** For example 5 for 5%. */
  taxPercent: number;
  notifyTicketCreated: boolean;
  notifyStageChanged: boolean;
  notifyEstimateReady: boolean;
  notifyReadyForPickup: boolean;
  vocabulary: Vocabulary;
}

type StoredBusiness = {
  name: string;
  timezone: string;
  currency: string;
  defaultCountry: string;
  ticketPrefix: string;
  settings: unknown;
  branding: unknown;
  featureFlags: unknown;
};

function toForm(row: StoredBusiness): Omit<SettingsForm, 'prefixLocked'> {
  const { photo, statusPage, vocabulary, tax, notifications } = BusinessSettingsSchema.parse(row.settings);
  const { displayName, logoUrl, colors, contact } = BrandingSchema.parse(row.branding);
  return {
    name: row.name,
    timezone: row.timezone,
    currency: row.currency,
    defaultCountry: row.defaultCountry,
    ticketPrefix: row.ticketPrefix,
    displayName: displayName ?? '',
    logoUrl: logoUrl ?? '',
    color: brandColour(colors.primary),
    phone: contact.phone ?? '',
    email: contact.email ?? '',
    address: contact.address ?? '',
    website: contact.website ?? '',
    ...FeatureFlagsSchema.parse(row.featureFlags),
    ...statusPage,
    maxPerTicket: photo.maxPerTicket,
    taxPercent: tax.rateBp / 100,
    notifyTicketCreated: notifications.ticketCreated,
    notifyStageChanged: notifications.stageChanged,
    notifyEstimateReady: notifications.estimateReady,
    notifyReadyForPickup: notifications.readyForPickup,
    vocabulary,
  };
}

const stored = {
  name: businesses.name,
  timezone: businesses.timezone,
  currency: businesses.currency,
  defaultCountry: businesses.defaultCountry,
  ticketPrefix: businesses.ticketPrefix,
  settings: businesses.settings,
  branding: businesses.branding,
  featureFlags: businesses.featureFlags,
};

export async function getSettings(actor: ActorContext): Promise<SettingsForm> {
  assertCan(actor, 'business.settings.manage');
  return withActor(actor, async (tx) => {
    const [row] = await tx.select(stored).from(businesses).where(eq(businesses.id, actor.businessId));
    if (!row) throw new NotFoundError();
    return { ...toForm(row), prefixLocked: await hasTickets(tx, actor) };
  });
}

async function hasTickets(tx: Tx, actor: ActorContext): Promise<boolean> {
  const rows = await tx
    .select({ id: tickets.id })
    .from(tickets)
    .where(eq(tickets.businessId, actor.businessId))
    .limit(1);
  return rows.length > 0;
}

export async function updateSettings(actor: ActorContext, raw: unknown): Promise<void> {
  const input = SettingsFormSchema.parse(raw);
  assertCan(actor, 'business.settings.manage');
  await withActor(actor, async (tx) => {
    const where = eq(businesses.id, actor.businessId);
    const [row] = await tx.select(stored).from(businesses).where(where).for('update');
    if (!row) throw new NotFoundError();
    if (input.ticketPrefix !== row.ticketPrefix && (await hasTickets(tx, actor))) {
      throw new ConflictError('QZ_PREFIX_LOCKED', STRINGS.errors.QZ_PREFIX_LOCKED);
    }
    const settings = BusinessSettingsSchema.parse(row.settings);
    const next: StoredBusiness = {
      name: input.name,
      timezone: input.timezone,
      currency: input.currency,
      defaultCountry: input.defaultCountry,
      ticketPrefix: input.ticketPrefix,
      settings: {
        ...(row.settings as object),
        photo: { ...settings.photo, maxPerTicket: input.maxPerTicket },
        statusPage: {
          showItemSummary: input.showItemSummary,
          showExpectedDate: input.showExpectedDate,
        },
        vocabulary: input.vocabulary,
        tax: { rateBp: Math.round(input.taxPercent * 100) },
        notifications: {
          ticketCreated: input.notifyTicketCreated,
          stageChanged: input.notifyStageChanged,
          estimateReady: input.notifyEstimateReady,
          readyForPickup: input.notifyReadyForPickup,
        },
      },
      branding: BrandingSchema.parse({
        displayName: input.displayName,
        logoUrl: input.logoUrl,
        // Uploaded separately (branding.ts); the settings form never clears it.
        logoPath: BrandingSchema.parse(row.branding).logoPath,
        colors: { primary: input.color },
        contact: {
          phone: input.phone,
          email: input.email,
          address: input.address,
          website: input.website,
        },
      }),
      featureFlags: { customerStatusPage: input.customerStatusPage, photoUpload: input.photoUpload },
    };
    await tx.update(businesses).set(next).where(where);
    await audit.record(
      tx,
      actor,
      'business.settings',
      'business',
      actor.businessId,
      { ...toForm(row) },
      { ...toForm(next) },
    );
    await events.emit(tx, actor, 'business.updated', 'business', actor.businessId, {});
  });
}
