# M19: Business types and labels

Design: `docs/superpowers/specs/2026-12-09-commercial-platform-design.md` §17. Branch `m14-commercial`.

## Decisions (to PLAN §16)
- Q92 to Q95 as in spec §17.
- Q96 Platform-level changes (business types now, plans in M20) are recorded in a new global table
  `platform_audit_log` (no grants to app roles; written only by the platform service through `withSystem`).
  `audit_log` needs a `business_id`, which a business type does not have.
- Q97 "Common sizes" at print time are a fixed list in code (40×30, 50×25, 50×50, 62×29, 100×50, 100×75 mm)
  plus a custom size, not six rows per business. The chosen size reuses the chosen preset's layout and fields;
  the QR scales with the label.
- Q98 A business type carries `service_key` and `service_name` (the one service type it gives a company), as
  well as the spec's columns.
- Q99 Type fields are copied with `service_type_id = null` (every service type of the company) and marked
  `from_business_type`. "Hide" is the existing archive; there is no delete (Q94 holds already).
- Q100 Provisioning without a type keeps today's two-type defaults (tests rely on it); only the `demo` seed
  business gets a type and so one service type.

## Steps
1. Schema: global `business_types`, `business_type_fields`, `platform_audit_log`; `businesses.business_type_id`;
   `custom_field_definitions.from_business_type`. Custom migration: RLS (select to authenticated for the two
   catalog tables, nothing for the audit table) and the six built-in types (today's four templates plus
   `mobile` and `laptops`). Architecture allow-lists updated.
2. Service (in `tenancy`, moved to `platform` in M20): `listBusinessTypes`, `getBusinessType`,
   `saveBusinessType`, `saveBusinessTypeField`, `moveBusinessTypeField`, `setBusinessTypeActive`,
   `copyFieldsToCompanies`. Provisioning reads the type from the database: words, identifier label, fields,
   label size. `TEMPLATES` removed; "add a service type" copies from a business type.
3. Platform screens: nav (Companies, Business types), `/platform/business-types` list and add,
   `/platform/business-types/[id]` edit with fields. New company picks from active types.
4. Admin, Fields marks fields "from your business type". Admin, Service types moves under "Advanced".
5. Labels at print time: preset, size (common or custom), items, copies on the label page and the PDF route.
6. QR branding: layout `qrColor` (dark only) and `qrLogo` (error correction H, logo ≤ 20 % of the QR width,
   a jsQR check of the worst case before saving). Same drawing in browser, PDF and the receipt's tracking QR.
7. Brevo: `.env.example` and DEPLOYMENT.md.
8. Tests: global tables readable, not writable, by tenants; provisioning copies type; editing a type leaves
   companies alone; copy fields adds missing only; label options; QR with logo decodes; dark colour rule.
