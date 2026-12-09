# M11 Generic and Customisable Businesses Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a business start from an industry template and make the system its own: service types, custom intake fields, its own words, renamed steps.

**Architecture:** Same engine and six steps. Templates are code copied at provisioning (D7). Custom fields use the existing `custom_field_definitions` table (one new column) and `tickets.custom_fields`, behind a new `services/fields` module. Words are a `vocabulary` block in business settings, injected into `STRINGS` tokens at render time.

**Tech Stack:** Next.js 16 (webpack), TypeScript strict, Drizzle, Zod 4, react-hook-form, Vitest, Playwright, local Supabase. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-09-generic-business-design.md` (read it and `CLAUDE.md` first; `CLAUDE.md` golden rules bind every task).

## Global Constraints

- Defaults without a template equal today's behaviour exactly (two service types, today's words); the existing 78 unit, 230 integration and 66 e2e tests pass unchanged except where a screen deliberately changes.
- No new tables, no new permission keys. Fields and steps use `workflow.manage`; service types `service_type.manage` (adding also needs `workflow.manage`); words `business.settings.manage`.
- Business logic only in `src/server/services/<module>/`; UI calls a module's `index.ts`; every service function takes `ActorContext` first and uses `withActor`.
- Permission checks only through `can()`/`assertCan()`. Never check role names.
- Only `services/workflow` changes `stage_id`, `on_hold`, `hold_*`, `resolution`, `closed_at` (renaming steps edits only `name`, `public_label`, `label`).
- All user text in `src/shared/strings/en.ts`; no literals in TSX. Zod schemas in `src/shared/schemas`, shared by client and server.
- Never log, audit or emit a custom field **value**; record keys only. `console.*` forbidden.
- Schema changes only via `pnpm db:generate` / `pnpm db:custom <name>`; never `drizzle-kit push`. Custom SQL needs `--> statement-breakpoint`.
- A field's `key` and a service type's `key` never change after creation. Archive, never delete.
- Words are 1–30 chars, no `{` `}` `<` `>`, trimmed, rendered as text.
- Commit locally per task as `feat(m11): …` ending with the harness attribution trailer. Do not push.

## Review Focus

1. A choice field value outside its options, a non-numeric number, an impossible date, or an unknown key must be rejected on the server, not just the form (Task 3, Task 4).
2. A field or service type archived after tickets used it: old tickets still show the value; archived types are not offered at intake; open tickets of an archived type still move through steps (Task 3, Task 8).
3. The customer status page must never show the label or value of a field that is not marked public (Task 5).
4. A word set to something odd (empty, 31+ chars, `{item}`, `<b>x</b>`, mixed case) is refused or shown as plain text; no raw `{item}` token ever appears on any screen (Task 2, Task 10).
5. Two fields with the same label, or a field definition id from another business, must not collide or be accepted (Task 3).

---

## File Structure

- Create `src/shared/domain/vocabulary.ts`: word set type, defaults, `fill()`.
- Create `src/components/app/vocabulary.tsx`: client `VocabularyProvider`, `useFill()`.
- Create `src/shared/schemas/fields.ts`: field definition form schema, `buildValuesSchema`.
- Create `src/server/services/fields/{index.ts,fields.service.ts,README.md}`.
- Create `src/server/services/tenancy/defaults/templates.ts`.
- Create `src/app/(staff)/admin/{fields,steps}/…` and extend `admin/service-types`, `admin/settings`.
- Modify `src/server/db/schema/config.ts` (+ generated migration), `src/shared/schemas/{tenancy,tickets}.ts`, `services/{tenancy,tickets,qr,workflow}`, intake form, ticket page, status page, `src/app/api/v1`, `scripts/{provision-business,seed}.ts`, `tests/fixtures`, `docs/PLAN.md`, `CLAUDE.md`.

---

### Task 1: Vocabulary type and `fill()`

**Files:**
- Create: `src/shared/domain/vocabulary.ts`, `src/shared/domain/vocabulary.test.ts`
- Modify: `src/shared/schemas/tenancy.ts` (`BusinessSettingsSchema`), `src/shared/schemas/tenancy.test.ts` if present

**Interfaces:**
- Produces: `WORD_KEYS = ['item','technician','repair','ticket'] as const`; `type Vocabulary = Record<WordKey,{one:string;many:string}>`; `DEFAULT_VOCABULARY`; `VocabularySchema` (Zod, each word `.trim().min(1).max(30)` refusing `{ } < >`, `.prefault` defaults); `fill(text: string, vocab: Vocabulary): string`.
- Token grammar: `{item}` singular, `{items}` plural, `{Item}`/`{Items}` first letter capitalised. Unknown tokens are left untouched.
- `BusinessSettingsSchema` gains `vocabulary: VocabularySchema.prefault({})`.

- [ ] **Step 1: Write failing tests** in `vocabulary.test.ts`: `fill('Add {Item}', defaults)` → `'Add Item'`; with `item:{one:'vehicle',many:'vehicles'}`: `fill('{Items} and {item}', v)` → `'Vehicles and vehicle'`; unknown `{foo}` unchanged; `VocabularySchema.parse({})` equals `DEFAULT_VOCABULARY`; each of `''`, `'x'.repeat(31)`, `'{item}'`, `'<b>'` fails `VocabularySchema`.
- [ ] **Step 2:** Run `pnpm test -- vocabulary` → FAIL (module missing).
- [ ] **Step 3:** Implement as specified. Defaults: item/items, technician/technicians, repair/repairs, ticket/tickets (lower case, equal to today's text).
- [ ] **Step 4:** Run `pnpm test -- vocabulary` → PASS; `pnpm typecheck` clean.
- [ ] **Step 5:** Commit `feat(m11): vocabulary type and token filling`.

---

### Task 2: Words everywhere (tokenise strings, provider, settings form)

**Files:**
- Modify: `src/shared/strings/en.ts`, `src/app/(staff)/layout.tsx`, `src/components/app/form.tsx` (`ErrorText` fills), every component that renders a tokenised string, `src/shared/schemas/tenancy.ts` (`SettingsFormSchema` gains `vocabulary`), `services/tenancy` (`getSettings`/`updateSettings` carry vocabulary), `admin/settings/settings-form.tsx`, `src/app/api/v1/respond.ts`, public `t/[token]/page.tsx`
- Create: `src/components/app/vocabulary.tsx`
- Test: `tests/e2e/words.spec.ts`, `tests/integration/settings.int.test.ts` (extend)

**Interfaces:**
- Consumes: Task 1 (`fill`, `Vocabulary`, `VocabularySchema`).
- Produces: `VocabularyProvider({vocabulary, children})`, `useFill(): (text:string)=>string`; server pages call `fill(text, business.settings.vocabulary)`. `getBusiness(actor)` already returns `settings`, so `settings.vocabulary` is the source. The public status page uses the vocabulary of the ticket's business (read through `qr.getPublicStatus`, add `vocabulary` to its DTO).

- [ ] **Step 1: Write failing tests.** Integration: `updateSettings` with `vocabulary.item = {one:'vehicle',many:'vehicles'}` persists and `getBusiness().settings.vocabulary.item.one === 'vehicle'`; `{one:'{item}'}` rejected. E2E `words.spec.ts`: admin sets technician → "mechanic" in Settings; the ticket page and intake page show "Mechanic"/"mechanic", the visible page text of Home, Tickets, a ticket, New ticket, Admin pages contains no `{` followed by a letter.
- [ ] **Step 2:** Run both → FAIL.
- [ ] **Step 3:** In `en.ts` replace the words item/technician/repair/ticket inside user-visible strings with tokens (grep each of the four words case-insensitively; do not touch keys, enum values or the `QZ_*` codes). Keep every default rendering identical to today's text. Apply `fill`/`useFill` at every render site found by grepping the changed keys; `ErrorText` fills its message; `respond.ts` fills with `DEFAULT_VOCABULARY`. Add a "Words" section to the settings form (eight inputs: singular and plural for four words) with strings in `STRINGS.settings`.
- [ ] **Step 4:** Run `pnpm test`, `pnpm test:int`, and `pnpm test:e2e -- words settings` → PASS; then run the full e2e suite once to prove defaults changed nothing.
- [ ] **Step 5:** Commit `feat(m11): businesses choose their own words`.

---

### Task 3: Custom field definitions (`services/fields`)

**Files:**
- Modify: `src/server/db/schema/config.ts` (add `isPublic: boolean('is_public').notNull().default(false)` to `customFieldDefinitions`); generate migration with `pnpm db:generate`
- Create: `src/shared/schemas/fields.ts`, `src/server/services/fields/{index.ts,fields.service.ts,README.md}`, `src/server/services/fields/fields.service.test.ts` (pure parts), `tests/integration/fields.int.test.ts`

**Interfaces:**
- Produces in `schemas/fields.ts`: `FieldDefinitionSchema` (`label` 1–60, `type` in `CUSTOM_FIELD_TYPES`, `options: string[]` 1–20 items 1–40 chars required only for `select`, `isRequired`, `isPublic`, `serviceTypeId?: uuid`); `type FieldDefinition = {id,key,label,type,options,isRequired,isPublic,isActive,position,serviceTypeId:string|null}`; `buildValuesSchema(defs: FieldDefinition[]): z.ZodType<Record<string,string|number|boolean>>` (strict: unknown keys rejected; optional unless `isRequired`; number finite; date `YYYY-MM-DD`; select ∈ options; empty string treated as missing).
- Produces in `services/fields`: `listFields(actor, serviceTypeId, {includeArchived?}): Promise<FieldDefinition[]>` (definitions for that type plus business-wide ones with null type, ordered by `position`), `createField(actor, raw): Promise<FieldDefinition>`, `updateField(actor, id, raw): Promise<FieldDefinition>` (label, options, required, public, position; never type or key), `archiveField(actor, id): Promise<void>`, `restoreField(actor, id): Promise<void>`. All `assertCan(actor,'workflow.manage')` except `listFields` (any signed-in staff with `ticket.read` or `ticket.create`). Key made from label (`slug`, lower snake case); a clash gets suffix `_2`, `_3`. Audit via `audit.record` with key and label only.

- [ ] **Step 1: Write failing tests.** Unit (`buildValuesSchema`): select outside options fails; number `'abc'` fails; date `'2026-13-40'` fails; unknown key fails; required missing fails with `STRINGS.validation.required`; `''` for an optional field is accepted and dropped. Integration (`fields.int.test.ts`, own business via fixtures): create two fields labelled "Odometer" → keys `odometer`, `odometer_2`; reception cannot create (`ForbiddenError`); archived field absent from default `listFields`, present with `includeArchived`; business B's admin cannot update business A's field id (`NotFoundError`); direct SQL cross-tenant read returns zero rows as the other tenant.
- [ ] **Step 2:** Run `pnpm test -- fields` and `pnpm test:int -- fields` → FAIL.
- [ ] **Step 3:** Implement. Migration is generated only; grants and policies for the table already exist (`GRANT SELECT, INSERT, UPDATE`; insert and update need `workflow.manage`), so add no custom SQL. Add the strings (`STRINGS.fields`, validation messages) in `en.ts`.
- [ ] **Step 4:** Run `pnpm db:reset && pnpm test && pnpm test:int` → PASS (AT4 still passes: the table is already in `fillTables`).
- [ ] **Step 5:** Commit `feat(m11): custom field definitions`.

---

### Task 4: Tickets store and show custom field values

**Files:**
- Modify: `src/shared/schemas/tickets.ts` (`IntakeSchema` gains `customFields: z.record(z.string(), z.unknown()).optional()`), `src/server/services/tickets/tickets.service.ts` (`createTicket`, ticket detail DTO gains `customFields: { key,label,type,value,isPublic }[]`), `src/app/api/v1/tickets/[id]/route.ts` (include it), `src/server/services/audit/redact-audit.ts`
- Test: `tests/integration/intake.int.test.ts` (extend)

**Interfaces:**
- Consumes: Task 3 (`listFields`, `buildValuesSchema`).
- Produces: `createTicket(actor, raw)` validates `input.customFields` against `buildValuesSchema(await listFields(actor, input.serviceTypeId))`, rejects with `ValidationError` using field-level paths, stores into `tickets.custom_fields`, audits `customFieldKeys: string[]` only, and never includes values in the audit or event payload. Detail DTO lists active definitions plus archived ones that have a stored value.

- [ ] **Step 1: Write failing integration tests.** Create a field `odometer` (number, required) on the electronics type; `createTicket` without it → `ValidationError` mentioning `odometer`; with `{odometer: 'x'}` → rejected; with `{odometer: 120000, ghost: 1}` → rejected (unknown key); with `{odometer: 120000}` → stored (`custom_fields = {"odometer":120000}`); the audit row's `after` contains `customFieldKeys: ['odometer']` and no `120000`; archive the field → the old ticket's detail still lists the value; a field of business B passed in business A → rejected.
- [ ] **Step 2:** Run `pnpm test:int -- intake` → FAIL.
- [ ] **Step 3:** Implement. Extend `redact-audit` so `customFields` objects are replaced with their keys.
- [ ] **Step 4:** Run `pnpm test && pnpm test:int` → PASS.
- [ ] **Step 5:** Commit `feat(m11): tickets store custom field values`.

---

### Task 5: Customer status page shows public fields only

**Files:**
- Modify: `src/server/services/qr/qr.service.ts` (`getPublicStatus` and `PublicTicketStatus` DTO), `src/app/(public)/t/[token]/page.tsx`, `src/shared/strings/en.ts`
- Test: `tests/integration/qr.int.test.ts` (extend or create), `tests/e2e/qr.spec.ts` (extend)

**Interfaces:**
- Produces: `PublicTicketStatus.ticket.fields: { label: string; value: string }[]` built from definitions with `is_public = true` and `is_active = true`, values formatted as text (yes/no for booleans). Selected through the existing privileged read; no other column of `custom_field_definitions` or `custom_fields` leaves the service.

- [ ] **Step 1: Write failing tests.** Business with a public field "Fuel level" and a private field "Keys handed over"; ticket has both values. DTO `fields` equals `[{label:'Fuel level',value:'Half'}]`; the rendered `/t/<token>` HTML contains "Fuel level" and does not contain "Keys handed over" nor its value.
- [ ] **Step 2:** Run the two tests → FAIL.
- [ ] **Step 3:** Implement per Interfaces.
- [ ] **Step 4:** Run `pnpm test:int -- qr` and `pnpm test:e2e -- qr` → PASS.
- [ ] **Step 5:** Commit `feat(m11): status page shows public fields`.

---

### Task 6: Intake form and ticket page render custom fields

**Files:**
- Create: `src/components/app/custom-fields.tsx` (`CustomFieldInputs`, `CustomFieldList`)
- Modify: `src/app/(staff)/tickets/new/page.tsx` and `intake-form.tsx`, `src/app/(staff)/tickets/[id]/page.tsx`, `STRINGS`
- Test: `tests/e2e/custom-fields.spec.ts`

**Interfaces:**
- Consumes: Task 3 (`listFields`, `FieldDefinition`), Task 4 (DTO).
- Produces: `CustomFieldInputs({definitions, register, errors})` rendering text, number, date, checkbox, select (native, 44px controls); the intake page loads definitions for every active type and the form shows the chosen type's fields; submitted values go in `customFields`. The ticket page shows a "Details" panel via `CustomFieldList`.

- [ ] **Step 1: Write failing e2e.** Admin (UI or fixture) creates a required "Odometer" number and a "Fuel level" select on the vehicles type; reception opens New ticket, picks that type, sees both fields, submits without Odometer and sees a field error, then fills both; the ticket page lists "Odometer" and "Fuel level" with the values. A type without fields shows no extra panel.
- [ ] **Step 2:** Run `pnpm test:e2e -- custom-fields` → FAIL.
- [ ] **Step 3:** Implement. Reuse `FormRow`, `NativeSelect`, `CheckboxRow`, `describedBy`. Switching type clears the previous type's values.
- [ ] **Step 4:** Run `pnpm test:e2e -- custom-fields intake` → PASS.
- [ ] **Step 5:** Commit `feat(m11): custom fields in intake and on the ticket`.

---

### Task 7: Templates and provisioning

**Files:**
- Create: `src/server/services/tenancy/defaults/templates.ts`
- Modify: `src/shared/schemas/tenancy.ts` (`ProvisionBusinessSchema` gains `template: z.enum(TEMPLATE_KEYS).optional()`), `tenancy.service.ts` (`provisionBusiness`, export `copyWorkflow`), `scripts/provision-business.ts` (`--template <key>`), `scripts/seed.ts` (third business "Vehicle Demo Co", slug `vehicles`, template `vehicles`), `tests/fixtures/index.ts` (`makeBusiness(template?)`)
- Test: `tests/integration/provisioning.int.test.ts` (extend)

**Interfaces:**
- Produces: `TEMPLATE_KEYS = ['electronics','vehicles','appliances','other'] as const`; `TEMPLATES: Record<TemplateKey,{ name; vocabulary: Partial<Vocabulary>; serviceTypes: {key,name,itemIdentifierLabel,presetRef:'small'|'large',fields:{key,label,type,options?,isRequired?,isPublic?}[]}[] }>` with the contents of the spec's template table (Electronics: "Laptop & electronics repair"; Vehicles: "Car service"; Appliances: "Appliance repair"; Other: "General repair", identifier "Reference number"). `provisionBusiness({ …, template })`: with a template, copies its types, fields and words (written into `businesses.settings.vocabulary`); without, behaves exactly as today. Both label presets are always copied.

- [ ] **Step 1: Write failing integration tests.** `makeBusiness()` unchanged counts (2 types, 16 stages, 32 transitions, 0 fields). For each template key: 1 type, 8 stages, 16 transitions, field count matches `TEMPLATES`, `getBusiness().settings.vocabulary.item.one` equals the template word; `pnpm workflow:check` passes with a business of every template present; `vehicles` template yields technician word `mechanic`.
- [ ] **Step 2:** Run `pnpm test:int -- provisioning` → FAIL.
- [ ] **Step 3:** Implement. Reuse `copyWorkflow` per type; insert fields with `position` by order.
- [ ] **Step 4:** Run `pnpm test:int -- provisioning && pnpm db:reset && pnpm db:seed && pnpm workflow:check` → PASS.
- [ ] **Step 5:** Commit `feat(m11): industry templates`.

---

### Task 8: Add and archive service types

**Files:**
- Modify: `services/tenancy/tenancy.service.ts` + `index.ts`, `admin/service-types/{page.tsx,actions.ts,service-type-form.tsx}`, `src/shared/schemas/tenancy.ts`, `STRINGS`
- Create: `admin/service-types/add-service-type.tsx`
- Test: `tests/integration/service-types.int.test.ts`, `tests/e2e/service-types.spec.ts`

**Interfaces:**
- Produces: `addServiceType(actor, raw: { name; itemIdentifierLabel; labelPresetId; fromTemplate?: {template: TemplateKey; typeKey: string} }): Promise<{id:string}>` (asserts `service_type.manage` and `workflow.manage`; key from name with `_2` suffix on clash; copies the default step set via `copyWorkflow`; copies the template type's fields when `fromTemplate`); `archiveServiceType(actor, id)` / `restoreServiceType(actor, id)` set `is_active`. `listServiceTypeSettings` gains `isActive` and returns archived ones.

- [ ] **Step 1: Write failing tests.** Integration: add type "Bike repair" → intake's `listServiceTypes` includes it; it has 8 stages and 16 transitions and passes `validateWorkflow`; adding the same name again gives key `bike_repair_2`; reception is refused; archive removes it from `listServiceTypes`, an existing ticket of that type can still transition; `createTicket` with an archived type → `QZ_SERVICE_TYPE`; from another tenant the id is `NotFoundError`. E2E: admin adds "Bike repair" from the Vehicles template, then reception can create a ticket for it.
- [ ] **Step 2:** Run both → FAIL.
- [ ] **Step 3:** Implement; the admin page gets an "Add service type" panel and an archive/restore button per type.
- [ ] **Step 4:** Run `pnpm test:int -- service-types`, `pnpm test:e2e -- service-types`, `pnpm workflow:check` → PASS.
- [ ] **Step 5:** Commit `feat(m11): add and archive service types`.

---

### Task 9: Admin screen for fields

**Files:**
- Create: `src/app/(staff)/admin/fields/{page.tsx,actions.ts,field-form.tsx}`
- Modify: `src/components/app/admin-pages.ts` (entry shown when `can(actor,'workflow.manage')`), `STRINGS`
- Test: `tests/e2e/admin-fields.spec.ts`

**Interfaces:**
- Consumes: Task 3 service functions only. Actions are thin: parse with `FieldDefinitionSchema` → service → `toActionResult` → `revalidatePath('/admin/fields')`.

- [ ] **Step 1: Write failing e2e.** Admin opens Admin → Fields, adds a "Warranty" yes/no field to a type, marks it public, edits its label, archives it (it moves to an "Archived" list and can be restored); a select field refuses to save without options; reception does not see the entry and gets not-found at the URL.
- [ ] **Step 2:** Run `pnpm test:e2e -- admin-fields` → FAIL.
- [ ] **Step 3:** Implement with the `Panel` and `FormRow` patterns used by service-types; field type cannot be changed after creation (shown read-only).
- [ ] **Step 4:** Run the spec → PASS; `pnpm lint && pnpm typecheck`.
- [ ] **Step 5:** Commit `feat(m11): admin screen for custom fields`.

---

### Task 10: Rename steps

**Files:**
- Modify: `src/server/services/workflow/{index.ts}` plus create `workflow/steps.service.ts`; `STRINGS`
- Create: `src/app/(staff)/admin/steps/{page.tsx,actions.ts,steps-form.tsx}`
- Test: `tests/integration/workflow-steps.int.test.ts`, `tests/e2e/admin-steps.spec.ts`

**Interfaces:**
- Produces: `listStepLabels(actor, serviceTypeId): Promise<{ stages: {id,key,name,publicLabel}[]; transitions: {id,fromKey,toKey,label}[] }>`; `renameSteps(actor, serviceTypeId, raw: { stages: {id; name; publicLabel}[]; transitions: {id; label}[] }): Promise<void>` asserting `workflow.manage`, each name/label trimmed 1–60 chars, touching only `name`, `public_label`, `label`, rejecting ids of another type or business, then re-running `validateWorkflow` for the type. Never touches `stage_id`, hold or close columns.

- [ ] **Step 1: Write failing tests.** Integration: rename "Inspection" → "Diagnosis" and public label → "Being diagnosed"; `getAvailableTransitions` shows the new button label; the public status page for a ticket at that step shows "Being diagnosed"; `''` rejected; a stage id from another business → `NotFoundError`; stage `key`s and transition graph unchanged; `workflow:check` passes. The architecture test (no writes to protected columns outside `services/workflow`) still passes. E2E: admin renames a step, a manager sees it on a ticket.
- [ ] **Step 2:** Run both → FAIL.
- [ ] **Step 3:** Implement; the screen shows one panel per active service type.
- [ ] **Step 4:** Run `pnpm test && pnpm test:int && pnpm test:e2e -- admin-steps workflow` → PASS.
- [ ] **Step 5:** Commit `feat(m11): rename steps and their labels`.

---

### Task 11: Docs, status and full verification

**Files:**
- Modify: `docs/PLAN.md` (§15 add "M11"; §16 rewrite Q47, amend Q40, add Q56 to Q60 below; §14 "Custom stages and fields UI" marks fields and renaming as built), `CLAUDE.md` (milestone list, Current status, test counts, deviations), `src/server/services/*/README.md` for `fields`, `docs/DEPLOYMENT.md` only if provisioning steps changed (`--template`).

New questions to record with their defaults:
- Q56 Templates are code copied at provisioning; an existing business is not changed when a template changes.
- Q57 Custom field values cannot be edited after intake in M11 (M12 closes the gap).
- Q58 Only four words are customisable; error messages from the API use the default words.
- Q59 Custom fields do not appear on labels, in search or on the dashboard.
- Q60 A field's type and key, and a service type's key, never change; archive instead of delete.

- [ ] **Step 1:** Update the docs above.
- [ ] **Step 2:** Run `set -o pipefail; pnpm lint && pnpm typecheck && pnpm test && pnpm test:int && pnpm test:e2e && pnpm db:reset && pnpm db:seed && pnpm workflow:check` and record the real counts.
- [ ] **Step 3:** Commit `docs: record M11` once everything passes; then stop and wait for the user's "next" (M12).

---

## Self-review

- Spec coverage: templates (7), service types (8), custom fields (3, 4, 6, 9), status page (5), `/api/v1` (4), words (1, 2), steps (10), docs and questions (11), testing sections spread across tasks. Admin "Words" lives in settings (2). Seed vehicles business (7).
- Consistency: `listFields`, `buildValuesSchema`, `FieldDefinition`, `fill`, `Vocabulary`, `addServiceType`, `renameSteps` are named identically wherever used.
- Known soft spot: Task 2 touches many files by grep; the e2e check for stray `{token}` text is the safety net.
