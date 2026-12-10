import { randomBytes } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { memberRoles, memberships, roles } from '@/server/db/schema';
import { withActor, type Tx } from '@/server/db/with-actor';
import { ForbiddenError, NotFoundError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import { assertStaffRoom } from '@/server/services/billing';
import * as events from '@/server/services/events';
import { assertCan, listMemberIdsWithGrant, scopeOf, type ActorContext } from '@/server/services/permissions';
import { CreateStaffSchema, MembershipIdSchema, SetRoleSchema } from '@/shared/schemas/users';
import { STRINGS } from '@/shared/strings/en';
import { createAuthUser, deleteAuthUser } from './auth-admin';
import { insertMembership, type NewMember } from './users.service';

/**
 * Creates the sign-in account, then the membership in the transaction opened by `run`; removes the account
 * again if that fails. Used by createStaffUser (under RLS) and by the provisioning scripts.
 */
export async function createAccount<T>(
  member: Omit<NewMember, 'userId'>,
  password: string,
  run: (work: (tx: Tx) => Promise<T>) => Promise<T>,
  after: (tx: Tx, ids: { userId: string; membershipId: string }) => Promise<T>,
): Promise<T> {
  const userId = await createAuthUser(member.email, password);
  try {
    return await run(async (tx) => {
      const { membershipId } = await insertMembership(tx, { ...member, userId });
      return after(tx, { userId, membershipId });
    });
  } catch (error) {
    await deleteAuthUser(userId);
    throw error;
  }
}

export async function createStaffUser(
  actor: ActorContext,
  raw: unknown,
): Promise<{ temporaryPassword: string }> {
  const input = CreateStaffSchema.parse(raw);
  assertCan(actor, 'user.manage');
  // The plan's staff band (spec §7); checked before the sign-in account is made.
  await assertStaffRoom(actor.businessId);
  const temporaryPassword = randomBytes(12).toString('base64url');
  return createAccount(
    { ...input, businessId: actor.businessId, mustChangePassword: true, createdBy: actor.userId },
    temporaryPassword,
    (work) => withActor(actor, work),
    async (tx, { membershipId }) => {
      await audit.record(tx, actor, 'user.create', 'membership', membershipId, undefined, input);
      await events.emit(tx, actor, 'user.created', 'membership', membershipId, { membershipId });
      return { temporaryPassword };
    },
  );
}

export interface StaffMember {
  membershipId: string;
  userId: string;
  displayName: string;
  email: string;
  isActive: boolean;
  roleKey: string;
  roleName: string;
}

const staffQuery = (tx: Tx, businessId: string) =>
  tx
    .select({
      membershipId: memberships.id,
      userId: memberships.userId,
      displayName: memberships.displayName,
      email: memberships.email,
      isActive: memberships.isActive,
      roleKey: roles.key,
      roleName: roles.name,
    })
    .from(memberships)
    .innerJoin(memberRoles, eq(memberRoles.membershipId, memberships.id))
    .innerJoin(roles, eq(roles.id, memberRoles.roleId))
    .where(eq(memberships.businessId, businessId))
    .orderBy(memberships.displayName);

export async function listStaff(actor: ActorContext): Promise<StaffMember[]> {
  assertCan(actor, 'user.manage');
  return withActor(actor, (tx) => staffQuery(tx, actor.businessId));
}

/**
 * The people a ticket can be assigned to: active members who record repairs on their own assigned tickets
 * (PLAN Q33). Defined by permission, never by role name.
 */
export async function listTechnicians(
  actor: ActorContext,
): Promise<{ userId: string; displayName: string }[]> {
  if (!scopeOf(actor, 'ticket.read')) throw new ForbiddenError();
  const ids = await listMemberIdsWithGrant(actor, 'repair.record', 'assigned');
  const staff = await withActor(actor, (tx) => staffQuery(tx, actor.businessId));
  return staff.filter((s) => ids.has(s.userId)).map(({ userId, displayName }) => ({ userId, displayName }));
}

/** Nobody changes their own role or deactivates themselves, so a business cannot lock itself out. */
async function assertOtherMember(tx: Tx, actor: ActorContext, membershipId: string) {
  const [member] = await tx
    .select({ userId: memberships.userId })
    .from(memberships)
    .where(and(eq(memberships.id, membershipId), eq(memberships.businessId, actor.businessId)));
  if (!member) throw new NotFoundError();
  if (member.userId === actor.userId) {
    throw new ForbiddenError('QZ_SELF_CHANGE', STRINGS.errors.QZ_SELF_CHANGE);
  }
}

export async function setRole(actor: ActorContext, raw: unknown): Promise<void> {
  const { membershipId, roleKey } = SetRoleSchema.parse(raw);
  assertCan(actor, 'user.manage');
  await withActor(actor, async (tx) => {
    await assertOtherMember(tx, actor, membershipId);
    const [role] = await tx
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.businessId, actor.businessId), eq(roles.key, roleKey)));
    if (!role) throw new NotFoundError();
    // The MVP gives each member one role.
    await tx.update(memberRoles).set({ roleId: role.id }).where(eq(memberRoles.membershipId, membershipId));
    await audit.record(tx, actor, 'user.set_role', 'membership', membershipId, undefined, { roleKey });
    await events.emit(tx, actor, 'user.updated', 'membership', membershipId, { membershipId });
  });
}

export async function deactivate(actor: ActorContext, raw: unknown): Promise<void> {
  const { membershipId } = MembershipIdSchema.parse(raw);
  assertCan(actor, 'user.manage');
  await withActor(actor, async (tx) => {
    await assertOtherMember(tx, actor, membershipId);
    await tx.update(memberships).set({ isActive: false }).where(eq(memberships.id, membershipId));
    await audit.record(tx, actor, 'user.deactivate', 'membership', membershipId);
    await events.emit(tx, actor, 'user.updated', 'membership', membershipId, { membershipId });
  });
}
