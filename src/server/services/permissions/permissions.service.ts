import { and, eq } from 'drizzle-orm';
import { memberRoles, memberships, rolePermissions, roles } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { ForbiddenError } from '@/server/lib/errors';
import {
  can,
  type PermissionKey,
  type PermissionMap,
  type Resource,
  type Scope,
} from '@/shared/permissions/can';
import type { ActorContext } from './types';

export function assertCan(actor: ActorContext, action: PermissionKey, resource?: Resource): void {
  if (!can(actor, action, resource)) throw new ForbiddenError();
}

export interface Grants {
  roleKeys: string[];
  roleNames: string[];
  permissions: PermissionMap;
}

/** Reads roles and permissions from the database. With several roles, the widest scope wins. */
export async function loadGrants(userId: string, businessId: string): Promise<Grants> {
  return withActor({ userId, businessId }, async (tx) => {
    const rows = await tx
      .select({
        roleKey: roles.key,
        roleName: roles.name,
        permission: rolePermissions.permissionKey,
        scope: rolePermissions.scope,
      })
      .from(memberships)
      .innerJoin(memberRoles, eq(memberRoles.membershipId, memberships.id))
      .innerJoin(roles, eq(roles.id, memberRoles.roleId))
      .leftJoin(rolePermissions, eq(rolePermissions.roleId, roles.id))
      .where(
        and(
          eq(memberships.userId, userId),
          eq(memberships.businessId, businessId),
          eq(memberships.isActive, true),
        ),
      );

    const permissions: Partial<Record<PermissionKey, Scope>> = {};
    const roleNames = new Map<string, string>();
    for (const row of rows) {
      roleNames.set(row.roleKey, row.roleName);
      if (!row.permission || !row.scope) continue;
      const key = row.permission as PermissionKey;
      if (permissions[key] !== 'all') permissions[key] = row.scope;
    }
    return { roleKeys: [...roleNames.keys()], roleNames: [...roleNames.values()], permissions };
  });
}

export async function loadPermissionMap(userId: string, businessId: string): Promise<PermissionMap> {
  return (await loadGrants(userId, businessId)).permissions;
}
