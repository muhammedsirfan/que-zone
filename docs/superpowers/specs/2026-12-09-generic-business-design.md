# M11: Generic and customisable businesses: design

Status: **waiting for the user's approval.** Nothing is built.
Next: M12 (client-level UI), then voice agent planning.

## Why
QUE ZONE must not read as "laptop and car repair". The user wants it to fit any repair shop that takes in an object: electronics and devices, vehicles, home appliances, and others. A business should be able to make it its own, and the result must be easy to show to clients. The later AI voice agent has to speak the business's own words and read its own fields, so this comes first.

## Goals
1. A new business starts from a **template** (Electronics & devices, Vehicles, Home appliances, Other).
2. An admin can **add and archive service types**.
3. An admin can define **custom fields** per service type (text, number, date, yes/no, choice). Staff fill them in at intake; the ticket page shows them; the status page shows only those marked public.
4. An admin can change the business's **words**: item, technician, repair, ticket.
5. An admin can **rename steps**, their customer-facing labels and their button labels.
6. Defaults for a business without a template equal today's behaviour exactly, so the existing tests stay green.

## Non-goals
- No new steps, no removing or reordering steps, no per-step form builder (the full workflow builder, rejected).
- No custom fields on labels, in search, or in the dashboard.
- Custom fields are not editable after intake (the ticket-edit gap exists today; M12 closes it for all fields).
- No other languages; the words are English only (D19).
- No salon or clinic style businesses (no object to tag).
- No new tables and no new permission keys.

## Anti-goals
A business changing its words must never change a rule: permissions, guards and step order stay code and data as they are. A custom field value must never reach a log, audit entry or event as raw text.

## Constraints
PLAN §2 decisions stay. In particular: business logic only in `services/<module>`, `withActor`, `can()`/`assertCan()`, strings only in `STRINGS`, Zod schemas shared, RLS and composite foreign keys, personal data redaction, no `drizzle-kit push`.

## Approaches considered
- **A. Templates, custom fields, per-business words (chosen by the user).** Same engine and six steps.
- B. Full workflow and form builder: too large, risks RLS and guards, not needed for repair shops.
- C. Wording only: no way to add an odometer or a warranty date.

## Design

### Templates (D7 extended)
`services/tenancy/defaults/templates.ts` holds the four templates. Each has service types (name, identifier label, label preset ref), custom fields per type, and a words set. `provisionBusiness({ template })` copies them into the new business's own rows, as D7 does today. With no template, it copies today's two service types and no fields, with today's words. `pnpm provision:business --template <key>` selects one.

| template | service types | fields (examples) | words |
|---|---|---|---|
| electronics | Laptop & electronics repair (Serial number) | Accessories received (text), Data backup needed (yes/no) | item: device |
| vehicles | Car service (Plate number) | Odometer km (number), Fuel level (choice), Keys handed over (yes/no) | item: vehicle, technician: mechanic, repair: service |
| appliances | Appliance repair (Serial number) | Purchase date (date), Under warranty (yes/no), Pickup or on-site (choice) | item: appliance, technician: engineer |
| other | General repair (Reference number) | none | neutral defaults |

No template stores a passcode or password field.

### Service types
Admin can add a type (from a template's type or blank) and archive one (`is_active = false`; existing tickets keep working; intake offers active types only). Adding runs the same copy of the default step set as provisioning (`copyWorkflow` is exported from `services/tenancy`). The type's `key` is made from its name and never changes. This replaces PLAN Q47.

### Custom fields
- New module `services/fields` owns `custom_field_definitions`: list, create, update (label, choices, required, public, active, position), archive. A key is made from the label once and never changes. Types: text, number, date, boolean, select. Archived fields stay visible on old tickets and are not asked for on new ones.
- One migration adds `is_public boolean not null default false` to `custom_field_definitions` (via `pnpm db:generate`). The builder verifies the table's grants allow `authenticated` to insert and update; if not, a custom migration adds exactly those.
- `fields.buildSchema(definitions)` returns a Zod schema for the intake values. The same schema runs in the form and on the server (shared schema folder; the definitions are passed in).
- Values live in `tickets.custom_fields` as `{ [key]: value }`. `tickets.createTicket` calls `fields` to validate, and unknown keys are rejected.
- Audit and events record the **keys** that were set, never the values. A redaction test covers this.
- The status page may show a value only when its definition is public. The whitelisted DTO from `qr.getPublicStatus` gets an extra `fields: { label, value }[]` and nothing else.
- `/api/v1` ticket responses include `customFields` with labels, so a future agent can read them.

### Words
`BusinessSettingsSchema` gets `vocabulary` (`.prefault({})`) with `item`, `technician`, `repair`, `ticket`, each singular and plural, lower case. Defaults equal today's text ("item", "technician", "repair", "ticket"). `STRINGS` entries that mention these words use `{item}`-style tokens (a capitalised token such as `{Item}` capitalises the word). `fmt` and one `vocab(business)` helper fill them. Only the four words are tokenised; the rest of `STRINGS` is untouched. `getBranding` stays the only source of business name and contact. Server error messages use the words too.

### Step names
`/admin/steps` lists each type's steps and their transitions. Admin edits `name`, `public_label` and the transition `label`. Nothing else. `check-workflow` still runs after each save. (Q40 is partly replaced: names stay free, keys stay fixed.)

### Admin screens
Under the existing "Admin" menu entry:
- Service types: add, archive (extends today's screen).
- Fields: one list per service type, add, edit, archive, mark public.
- Steps: rename.
- Words: a section of the existing settings screen.
Permissions: `service_type.manage` for service types (adding one also needs `workflow.manage`, because it copies steps); `workflow.manage` for fields and steps (the existing RLS policies on `custom_field_definitions` and `workflow_*` already require it); `business.settings.manage` for words. No new keys. Admin holds all three.

### Where code goes
`services/fields` (new), `services/tenancy` (templates, vocabulary, add/archive type, step rename), `services/tickets` (validate and store values), `services/qr` (public DTO), `src/shared/schemas/{fields,tenancy}.ts`, `src/shared/strings/en.ts`, admin routes under `src/app/(staff)/admin/`, intake form and ticket page render fields.

## Testing
- Unit: field schema builder per type; vocabulary token filling.
- Integration: each template provisions a valid workflow (`workflow:check`); add/archive type; field create/validate/reject unknown key; value redaction in audit; public DTO shows only public fields; cross-tenant isolation for new reads.
- E2E: admin adds a type and a field, a ticket records it, the ticket page shows it; changing "technician" to "mechanic" shows in the nav and ticket page; the earlier suite passes unchanged.

## Decisions made by me (the user can overrule)
- Templates are code, copied at provisioning (extends D7).
- Custom field values are not editable after intake in M11.
- Only four words are customisable.
- Admins can rename steps but not add or remove them.
- New questions Q56 to Q60 go into PLAN §16 with these defaults; Q47 and part of Q40 are rewritten.

## Left to the builder
Exact field-type controls, field ordering controls, copy for the new admin screens, the seed (add a vehicles demo business), and the order of work inside the milestone.
