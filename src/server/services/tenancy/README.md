# tenancy

**Purpose:** businesses (tenants), their settings and branding, and the defaults copied into a new one.

**Public functions** (`index.ts`)

- `provisionBusiness(input)`: system only.
- `getBusiness(actor)`, `nextTicketNumber(tx, prefix)`.
- `getBranding(businessId)`: the only source of a business's name, logo, colour and contact details.
- `getPublicBrandingBySlug(slug)`: public, name, logo and colour for `/w/{slug}`.
- `uploadLogo(actor, bytes)`, `removeLogo(actor)`: `business.settings.manage`. PNG or JPEG, at most 1 MB,
  checked by its first bytes; stored in the public `brand-assets` bucket.
- `getSettings(actor)`, `updateSettings(actor, input)`: `business.settings.manage`.
- `listServiceTypeSettings(actor)`, `updateServiceType(actor, input)`: `service_type.manage`.

**Tables owned:** `businesses`, `business_counters`; edits `service_types`.

**Events:** `business.updated`.

**M23:** `getOnboarding(actor)` and `dismissOnboarding(actor)` (`onboarding.service.ts`): the welcome checklist, computed from the data (Q126).
