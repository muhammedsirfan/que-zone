import { and, eq } from 'drizzle-orm';
import { memberRoles, memberships, rolePermissions, roles, tickets } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { ForbiddenError, NotFoundError } from '@/server/lib/errors';
import { CUSTOMER_ROLE } from '@/shared/domain/enums';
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

/** The value stored in actor_type columns. */
export function actorTypeOf(actor: ActorContext): 'staff' | 'system' | 'agent' | 'customer' {
  return actor.kind === 'user' ? 'staff' : actor.kind;
}

/**
 * Loads the ticket's assignment and checks the permission against it. Lives here so that modules working
 * on a ticket's children need not depend on the tickets module. Unreadable tickets look "not found".
 */
export async function assertCanOnTicket(
  actor: ActorContext,
  action: PermissionKey,
  ticketId: string,
): Promise<Resource> {
  const [ticket] = await withActor(actor, (tx) =>
    tx
      .select({ assignedTechnicianId: tickets.assignedTechnicianId })
      .from(tickets)
      .where(and(eq(tickets.id, ticketId), eq(tickets.businessId, actor.businessId))),
  );
  if (!ticket) throw new NotFoundError();
  const resource: Resource = { type: 'ticket', assignedTechnicianId: ticket.assignedTechnicianId };
  assertCan(actor, action, resource);
  return resource;
}

export async function listRoles(actor: ActorContext): Promise<{ key: string; name: string }[]> {
  return withActor(actor, (tx) =>
    tx
      .select({ key: roles.key, name: roles.name })
      .from(roles)
      .where(eq(roles.businessId, actor.businessId))
      .orderBy(roles.name),
  );
}

/** User ids of active members who hold the permission with exactly this scope. */
export async function listMemberIdsWithGrant(
  actor: ActorContext,
  permission: PermissionKey,
  scope: Scope,
): Promise<Set<string>> {
  const rows = await withActor(actor, (tx) =>
    tx
      .select({ userId: memberships.userId })
      .from(memberships)
      .innerJoin(memberRoles, eq(memberRoles.membershipId, memberships.id))
      .innerJoin(rolePermissions, eq(rolePermissions.roleId, memberRoles.roleId))
      .where(
        and(
          eq(memberships.businessId, actor.businessId),
          eq(memberships.isActive, true),
          eq(rolePermissions.permissionKey, permission),
          eq(rolePermissions.scope, scope),
        ),
      ),
  );
  return new Set(rows.map((r) => r.userId));
}

/**
 * The voice agent calling the agent API with one of the business's keys (Q109): no user, no membership,
 * only the two agent permissions. Used only by `services/voice`.
 */
export function agentActor(businessId: string, requestId: string): ActorContext {
  return {
    kind: 'agent',
    userId: null,
    businessId,
    roleKeys: [],
    permissions: { 'agent.lookup': 'all', 'agent.note': 'all' },
    requestId,
  };
}

/**
 * The actor for a customer who holds a valid tracking link (Q87): no user, the role key `customer`, and
 * only what approving an estimate needs. Used only by `services/tracking`.
 */
export function customerActor(businessId: string, requestId: string): ActorContext {
  return {
    kind: 'customer',
    userId: null,
    businessId,
    roleKeys: [CUSTOMER_ROLE],
    permissions: { 'ticket.read': 'all', 'ticket.transition': 'all', 'approval.record': 'all' },
    requestId,
  };
}
