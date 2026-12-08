import { businesses, rolePermissions, roles } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { ProvisionBusinessSchema, type ProvisionBusinessInput } from '@/shared/schemas/tenancy';
import { DEFAULT_ROLE_PERMISSIONS, DEFAULT_ROLES } from './defaults/roles';
import type { PermissionKey, Scope } from '@/shared/permissions/keys';

/** Creates a tenant and copies the product defaults into it. System only: no actor exists yet. */
export async function provisionBusiness(input: ProvisionBusinessInput): Promise<{ businessId: string }> {
  const data = ProvisionBusinessSchema.parse(input);
  return withSystem(async (tx) => {
    const [business] = await tx.insert(businesses).values(data).returning({ id: businesses.id });
    if (!business) throw new Error('Business insert returned no row');

    const created = await tx
      .insert(roles)
      .values(
        DEFAULT_ROLES.map((r) => ({ businessId: business.id, key: r.key, name: r.name, isSystem: true })),
      )
      .returning({ id: roles.id, key: roles.key });

    await tx.insert(rolePermissions).values(
      created.flatMap((role) =>
        Object.entries(DEFAULT_ROLE_PERMISSIONS[role.key as keyof typeof DEFAULT_ROLE_PERMISSIONS]).map(
          ([permissionKey, scope]) => ({
            businessId: business.id,
            roleId: role.id,
            permissionKey: permissionKey as PermissionKey,
            scope: scope as Scope,
          }),
        ),
      ),
    );

    return { businessId: business.id };
  });
}
