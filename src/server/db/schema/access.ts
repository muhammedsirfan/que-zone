import { boolean, foreignKey, index, pgTable, text, unique, uuid } from 'drizzle-orm/pg-core';
import { authUsers } from 'drizzle-orm/supabase';
import { createdAt, createdBy, id, updatedAt } from './columns';
import { permScope } from './enums';
import { businesses } from './tenancy';

const businessId = () =>
  uuid('business_id')
    .notNull()
    .references(() => businesses.id);

export const memberships = pgTable(
  'memberships',
  {
    id: id(),
    businessId: businessId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => authUsers.id),
    displayName: text('display_name').notNull(),
    email: text('email').notNull(),
    isActive: boolean('is_active').notNull().default(true),
    mustChangePassword: boolean('must_change_password').notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    createdBy: createdBy(),
  },
  (t) => [
    unique('memberships_business_user').on(t.businessId, t.userId),
    // Target of composite foreign keys: keeps child rows inside the same business.
    unique('memberships_id_business').on(t.id, t.businessId),
    index('memberships_user').on(t.userId),
  ],
);

/** Global catalog (PLAN D6). */
export const permissions = pgTable('permissions', {
  key: text('key').primaryKey(),
  description: text('description').notNull(),
  allowedScopes: permScope('allowed_scopes').array().notNull(),
});

export const roles = pgTable(
  'roles',
  {
    id: id(),
    businessId: businessId(),
    key: text('key').notNull(),
    name: text('name').notNull(),
    isSystem: boolean('is_system').notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique('roles_business_key').on(t.businessId, t.key),
    unique('roles_id_business').on(t.id, t.businessId),
  ],
);

export const memberRoles = pgTable(
  'member_roles',
  {
    id: id(),
    businessId: businessId(),
    membershipId: uuid('membership_id').notNull(),
    roleId: uuid('role_id').notNull(),
    createdAt: createdAt(),
    createdBy: createdBy(),
  },
  (t) => [
    unique('member_roles_member_role').on(t.membershipId, t.roleId),
    index('member_roles_business').on(t.businessId),
    foreignKey({
      name: 'member_roles_membership_same_business',
      columns: [t.membershipId, t.businessId],
      foreignColumns: [memberships.id, memberships.businessId],
    }),
    foreignKey({
      name: 'member_roles_role_same_business',
      columns: [t.roleId, t.businessId],
      foreignColumns: [roles.id, roles.businessId],
    }),
  ],
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: id(),
    businessId: businessId(),
    roleId: uuid('role_id').notNull(),
    permissionKey: text('permission_key')
      .notNull()
      .references(() => permissions.key),
    scope: permScope('scope').notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    unique('role_permissions_role_key').on(t.roleId, t.permissionKey),
    index('role_permissions_business').on(t.businessId),
    foreignKey({
      name: 'role_permissions_role_same_business',
      columns: [t.roleId, t.businessId],
      foreignColumns: [roles.id, roles.businessId],
    }),
  ],
);
