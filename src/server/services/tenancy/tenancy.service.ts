import { eq, sql } from 'drizzle-orm';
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
import type { ActorContext } from '@/server/services/permissions';
import { formatTicketNumber } from '@/shared/domain/ticket-number';
import type { PermissionKey, Scope } from '@/shared/permissions/keys';
import {
  BusinessSettingsSchema,
  FeatureFlagsSchema,
  ProvisionBusinessSchema,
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
