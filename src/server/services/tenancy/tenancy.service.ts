import { and, eq, isNull, sql } from 'drizzle-orm';
import {
  businesses,
  labelPresets,
  rolePermissions,
  roles,
  serviceTypes,
  workflowStages,
  workflowTransitions,
} from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { withActor, type Tx } from '@/server/db/with-actor';
import { NotFoundError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import { assertCan, type ActorContext } from '@/server/services/permissions';
import { formatTicketNumber } from '@/shared/domain/ticket-number';
import type { PermissionKey, Scope } from '@/shared/permissions/keys';
import {
  BrandingSchema,
  BusinessSettingsSchema,
  FeatureFlagsSchema,
  ProvisionBusinessSchema,
  ServiceTypeSchema,
  SettingsFormSchema,
  type ProvisionBusinessInput,
} from '@/shared/schemas/tenancy';
import { DEFAULT_LABEL_PRESETS, DEFAULT_SERVICE_TYPES } from './defaults/labels';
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

async function copyServiceTypes(tx: Tx, businessId: string) {
  const presetIds = new Map<string, string>();
  for (const { ref, fields, ...preset } of DEFAULT_LABEL_PRESETS) {
    const row = one(
      await tx
        .insert(labelPresets)
        .values({ ...preset, fields: [...fields], businessId })
        .returning({ id: labelPresets.id }),
    );
    presetIds.set(ref, row.id);
  }

  for (const { presetRef, ...type } of DEFAULT_SERVICE_TYPES) {
    const serviceType = one(
      await tx
        .insert(serviceTypes)
        .values({ ...type, businessId, labelPresetId: presetIds.get(presetRef)! })
        .returning({ id: serviceTypes.id }),
    );
    await copyWorkflow(tx, businessId, serviceType.id);
  }
}

async function copyWorkflow(tx: Tx, businessId: string, serviceTypeId: string) {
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

/** Creates a tenant and copies the product defaults into it. System only: no actor exists yet. */
export async function provisionBusiness(input: ProvisionBusinessInput): Promise<{ businessId: string }> {
  const data = ProvisionBusinessSchema.parse(input);
  return withSystem(async (tx) => {
    const business = one(await tx.insert(businesses).values(data).returning({ id: businesses.id }));
    await copyRoles(tx, business.id);
    await copyServiceTypes(tx, business.id);
    return { businessId: business.id };
  });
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
  const { displayName, logoUrl, colors, contact } = BrandingSchema.parse(row.branding);
  return {
    name: displayName ?? row.name,
    logoUrl: logoUrl ?? null,
    color: colors.primary,
    phone: contact.phone ?? null,
    email: contact.email ?? null,
    address: contact.address ?? null,
    website: contact.website ?? null,
  };
}

export interface ServiceTypeSettings {
  id: string;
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

/** What the settings screen shows and saves. Empty text means "not given". */
export interface SettingsForm {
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
}

type StoredBusiness = { settings: unknown; branding: unknown; featureFlags: unknown };

function toForm(row: StoredBusiness): SettingsForm {
  const { photo, statusPage } = BusinessSettingsSchema.parse(row.settings);
  const { displayName, logoUrl, colors, contact } = BrandingSchema.parse(row.branding);
  return {
    displayName: displayName ?? '',
    logoUrl: logoUrl ?? '',
    color: colors.primary,
    phone: contact.phone ?? '',
    email: contact.email ?? '',
    address: contact.address ?? '',
    website: contact.website ?? '',
    ...FeatureFlagsSchema.parse(row.featureFlags),
    ...statusPage,
    maxPerTicket: photo.maxPerTicket,
  };
}

const stored = {
  settings: businesses.settings,
  branding: businesses.branding,
  featureFlags: businesses.featureFlags,
};

export async function getSettings(actor: ActorContext): Promise<SettingsForm> {
  assertCan(actor, 'business.settings.manage');
  const [row] = await withActor(actor, (tx) =>
    tx.select(stored).from(businesses).where(eq(businesses.id, actor.businessId)),
  );
  if (!row) throw new NotFoundError();
  return toForm(row);
}

export async function updateSettings(actor: ActorContext, raw: unknown): Promise<void> {
  const input = SettingsFormSchema.parse(raw);
  assertCan(actor, 'business.settings.manage');
  await withActor(actor, async (tx) => {
    const where = eq(businesses.id, actor.businessId);
    const [row] = await tx.select(stored).from(businesses).where(where).for('update');
    if (!row) throw new NotFoundError();
    const settings = BusinessSettingsSchema.parse(row.settings);
    const next: StoredBusiness = {
      settings: {
        photo: { ...settings.photo, maxPerTicket: input.maxPerTicket },
        statusPage: {
          showItemSummary: input.showItemSummary,
          showExpectedDate: input.showExpectedDate,
        },
      },
      branding: BrandingSchema.parse({
        displayName: input.displayName,
        logoUrl: input.logoUrl,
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
  });
}
