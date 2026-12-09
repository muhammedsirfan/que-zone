# tenancy

**Purpose:** businesses (tenants), their settings and branding, and the defaults copied into a new one.

**Public functions** (`index.ts`)

- `provisionBusiness(input)`: system only.
- `getBusiness(actor)`, `nextTicketNumber(tx, prefix)`.
- `getBranding(businessId)`: the only source of a business's name, logo, colour and contact details.
- `getSettings(actor)`, `updateSettings(actor, input)`: `business.settings.manage`.
- `listServiceTypeSettings(actor)`, `updateServiceType(actor, input)`: `service_type.manage`.

**Tables owned:** `businesses`, `business_counters`; edits `service_types`.

**Events:** `business.updated`.
