# permissions

**Purpose:** answers "may this actor do this?" from database rows.

**Public functions:** `assertCan`, `loadGrants`, `loadPermissionMap`, plus `can` / `scopeOf` re-exported from
`@/shared/permissions/can`. **Types:** `ActorContext`.

**Tables owned:** `permissions` (global catalog), `roles`, `member_roles`, `role_permissions`.

**Events:** none.
