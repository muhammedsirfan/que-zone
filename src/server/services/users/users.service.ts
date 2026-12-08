import { and, eq, sql } from 'drizzle-orm';
import { memberRoles, memberships, roles } from '@/server/db/schema';
import { withActor, withUser, type Tx } from '@/server/db/with-actor';
import { NotFoundError } from '@/server/lib/errors';
import { loadGrants, type ActorContext } from '@/server/services/permissions';

export interface NewMember {
  businessId: string;
  userId: string;
  displayName: string;
  email: string;
  roleKey: string;
  mustChangePassword: boolean;
  createdBy?: string | null;
}

/** The caller provides the transaction, so scripts can run it as system and admins under RLS. */
export async function insertMembership(tx: Tx, member: NewMember): Promise<{ membershipId: string }> {
  const [role] = await tx
    .select({ id: roles.id })
    .from(roles)
    .where(and(eq(roles.businessId, member.businessId), eq(roles.key, member.roleKey)));
  if (!role) throw new NotFoundError();

  const { roleKey: _roleKey, ...values } = member;
  const [membership] = await tx.insert(memberships).values(values).returning({ id: memberships.id });
  if (!membership) throw new Error('Membership insert returned no row');

  await tx.insert(memberRoles).values({
    businessId: member.businessId,
    membershipId: membership.id,
    roleId: role.id,
    createdBy: member.createdBy,
  });
  return { membershipId: membership.id };
}

export interface Session {
  actor: ActorContext;
  member: { displayName: string; mustChangePassword: boolean };
  roleNames: string[];
}

/** Builds the actor for a signed-in user. Returns null without exactly one active membership. */
export async function loadSession(userId: string, requestId: string): Promise<Session | null> {
  const rows = await withUser(userId, (tx) =>
    tx
      .select({
        businessId: memberships.businessId,
        displayName: memberships.displayName,
        mustChangePassword: memberships.mustChangePassword,
      })
      .from(memberships)
      .where(and(eq(memberships.userId, userId), eq(memberships.isActive, true))),
  );
  const [membership, extra] = rows;
  if (!membership || extra) return null;

  const grants = await loadGrants(userId, membership.businessId);
  return {
    actor: {
      kind: 'user',
      userId,
      businessId: membership.businessId,
      roleKeys: grants.roleKeys,
      permissions: grants.permissions,
      requestId,
    },
    member: { displayName: membership.displayName, mustChangePassword: membership.mustChangePassword },
    roleNames: grants.roleNames,
  };
}

/** A user may clear only their own flag, through a SECURITY DEFINER function. */
export async function markPasswordChanged(actor: ActorContext): Promise<void> {
  await withActor(actor, async (tx) => {
    await tx.execute(sql`select app.mark_password_changed()`);
  });
}
