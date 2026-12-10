# audit

**Purpose:** the append-only audit log, with personal data masked.

**Public functions:** `record(tx, actor, action, entityType, entityId, before?, after?)`; `listAuditLog(actor, { before?, entity? })` for the activity log screen (`audit.read`, Q127).

**Tables owned:** `audit_log`.

**Events:** none.
