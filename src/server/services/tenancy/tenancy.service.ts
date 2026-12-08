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
import type { Tx } from '@/server/db/with-actor';
import type { PermissionKey, Scope } from '@/shared/permissions/keys';
import { ProvisionBusinessSchema, type ProvisionBusinessInput } from '@/shared/schemas/tenancy';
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
