# users

**Purpose:** staff accounts and their membership in a business.

**Public functions:** `loadSession`, `markPasswordChanged`, `createStaffUser`, `listStaff`,
`listTechnicians`, `setRole`, `deactivate`; plus `createAccount`, `insertMembership`, `createAuthUser` and
`deleteAuthUser` for the provisioning scripts.

**Tables owned:** `memberships`.

**Events:** `user.created`, `user.updated`.
