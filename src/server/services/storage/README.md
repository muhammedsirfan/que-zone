# storage

**Purpose:** file storage behind an interface (`StorageProvider`), currently Supabase Storage.

**Public functions:** `getStorage()`.

**Owns:** the private `ticket-photos` bucket. It does not check permissions: callers must.
