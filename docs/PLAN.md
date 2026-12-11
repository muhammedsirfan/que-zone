# QUE ZONE — MVP Plan

> Status: **APPROVED 2026-12-08.** User answers are recorded in §16.
> Audience: the engineer (human or Claude Sonnet) who builds the milestones. Follow this document literally.
> If something is not specified here, do **not** invent it: add it to §16 Open questions with a default, and tell the user.

---

## 0. How to use this document

- Read §1–§3 once. Then before each milestone read §15 (that milestone) and every section it references.
- §2 "Decisions" are final. Do not reopen them without the user's say-so.
- Names in `code font` (tables, functions, files, permission keys, stage keys) are binding. Use them exactly.
- Library versions are **not** fixed here. Use the latest stable version at scaffold time (M1), then record the versions in `CLAUDE.md` → "Pinned versions". Before using an API you are unsure about (Next.js, Supabase SSR, Drizzle, Zod, Tailwind, shadcn), read that library's current docs. APIs change between majors.

---

## 1. Product summary

QUE ZONE is a configurable multi-tenant ticketing system for service businesses: laptop and electronics repair, car service, and similar. Staff take an item in (intake), then move it through a data-driven workflow: Intake → Inspection → Estimate → Approval → Repair → Testing → Handover. Every item gets a QR tag. Staff who scan the tag open the ticket. Customers who scan it see a read-only status page.

MVP scope = §1 of the brief: auth and roles, customers, tickets, intake with photos, workflow engine, stage records, notes, search and dashboard, audit and history, QR tags and labels, customer status page, PWA shell.
LATER scope (design only) = §14.

---

## 2. Decisions (do not re-litigate)

| # | Decision | Why |
|---|----------|-----|
| D1 | **Single Next.js app** (App Router, TypeScript strict), not a monorepo. pnpm. | Smallest setup that works. Modules are folders with public interfaces, so a later split is mechanical. |
| D2 | **All business logic lives in `src/server/services/<module>/`.** That folder *is* the module. UI (Server Components, Server Actions) and API route handlers only call a module's `index.ts`. | Brief requires a service layer that a future agent API can reuse. |
| D3 | **Every service function takes an `ActorContext` first** (`{ kind: 'user' \| 'system' \| 'agent', userId, businessId, roleKeys, permissions, requestId }`), never a Supabase session or request. | The agent API, the voice agent and system jobs plug in later without rewrites. |
| D4 | **Drizzle connects as a privileged role, so it bypasses RLS by default.** All request-scoped DB work therefore runs in `withActor(actor, fn)`. That opens a transaction, sets `request.jwt.claims` and `app.business_id`, and runs `SET LOCAL ROLE authenticated`, so **RLS is enforced on every query**. Services still filter by `business_id` explicitly (defence in depth). Only `withSystem(fn)` bypasses RLS, and it may be imported only by `services/qr` (public status), `services/tenancy` (provisioning), `services/ratelimit`, `services/events` (the dispatcher `dispatchPending` only), `scripts/` and tests. An architecture test enforces this. | Otherwise the RLS tests pass vacuously. |
| D5 | **One migration system: drizzle-kit.** Tables come from the Drizzle schema (`pnpm db:generate`). RLS policies, SQL functions, triggers, grants and the storage bucket go in **custom SQL migrations** (`pnpm db:custom <name>`). All migrations live in `drizzle/`. Never use `drizzle-kit push`. The Supabase CLI is used **only** to run the local stack (`supabase start`) and has no `supabase/migrations`. | Two migration tools on one DB conflict. |
| D6 | **Tenancy:** a `business_id` column plus RLS on every table except three documented global tables: `businesses` (the tenant itself), `permissions` (the global catalog of permission keys), and `rate_limit_buckets` (unauthenticated public traffic). An automated test fails if any other table lacks `business_id` or RLS. | The brief says "business_id on every table". These three are the only sensible exceptions. |
| D7 | **Per-business config is copied at provisioning.** `provisionBusiness()` copies default roles, role_permissions, service types, workflow stages, workflow transitions and label presets from code templates (`src/server/services/tenancy/defaults/`) into rows owned by the new business. After that each business can diverge by editing its own rows. | Workflow and permissions are data per business, as the brief requires. |
| D8 | **`can(actor, action, resource?)` is a pure isomorphic function** in `src/shared/permissions/can.ts`. It reads the actor's permission map (loaded from `role_permissions`) with **scope** (`all` \| `assigned`). The same rule is mirrored in RLS through `app.perm_scope()`. UI code never compares role keys. | The brief says "never scatter role checks". Technicians need scope, not just a role. |
| D9 | **Only the workflow engine changes stage, hold, resolution or closed state.** This is enforced three ways: (1) a DB trigger rejects changes to those columns unless the transaction-local flag `qz.engine = 'on'` is set, and only the engine sets it; (2) an architecture test greps for writes to those columns outside `services/workflow`; (3) code review. | The brief says "No other code may change a ticket's stage". |
| D10 | **Transition rules are data. Guard implementations are code.** `workflow_transitions.guards` is JSON such as `[{"key":"estimate_exists"}]`. Each key maps to a fixed function in the guard registry (`services/workflow/guards.ts`). Unknown keys fail closed. | Changing transition rows changes behaviour without code. New kinds of check need code, which is acceptable. |
| D11 | **Each transition is one DB transaction:** lock the ticket row (`FOR UPDATE`), check the expected from-stage and version, validate, update the ticket, then write history, audit and the event. It accepts an optional `idempotencyKey`. | Concurrency safety now; the offline outbox needs idempotency later. |
| D12 | **Append-only tables:** `notes`, `ticket_history`, `audit_log`, and all stage records (`inspections`, `estimates`, `approvals`, `repair_entries`, `test_results`, `handovers`). A trigger blocks UPDATE/DELETE and grants revoke them. Corrections are new rows with `supersedes_id`. `events` allows updates only to its dispatch columns. | The brief says notes are "append-only, original kept". Audit integrity. |
| D13 | **Domain events use an outbox:** `events.emit(tx, …)` inserts into `events` inside the same transaction. After commit, an in-process dispatcher calls registered subscribers and marks `dispatched_at`. A failed subscriber leaves the row for a later retry job (LATER). | Future modules react without editing core code, and no events are lost. |
| D14 | **Money** is stored as `amount_minor bigint` plus `currency char(3)`. **Times** are `timestamptz`, always UTC. `expected_date` is a `date` in the business's time zone. **Phones** are E.164 and parsed with `libphonenumber-js` using the business's `default_country`. | Brief foundations. |
| D15 | **Photos:** private Supabase bucket `ticket-photos`, path `{business_id}/{ticket_id}/{uuid}.{ext}`. The browser compresses the image, the server issues a signed upload URL, the browser uploads directly, and the server confirms (checks size and type) before inserting a row. Images are shown through short-lived signed URLs. Storage RLS checks the first path segment against the business. | Free tier, fast on phones, tenant-safe. |
| D16 | **QR token:** `kid(1) + base64url(uuid 16 bytes)(22) + base64url(HMAC-SHA256(secret[kid], ticketId + ":" + qr_token_version) first 12 bytes)(16)` = 39 chars. URL: `{APP_BASE_URL}/t/{token}`. Revoke or regenerate bumps `qr_token_version`. The secret is in env (`QR_SECRETS`), never in the DB. The `kid` allows secret rotation. | The brief requires a signed, revocable token. It is short enough for a 15 mm QR. |
| D17 | **The public status page reads through one whitelisted DTO** (`PublicTicketStatus`) built by `services/qr`. It never selects from `notes` or the stage-record tables. A test asserts that internal note text never appears in its HTML. It sends `Referrer-Policy: no-referrer`. | The token is in the URL. Internal notes must never leak. |
| D18 | **Rate limiting** is a Postgres-backed fixed-window counter (`app.rate_limit_hit()`), keyed by route plus an HMAC hash of the IP. In-memory limits do not work on serverless. | Free and works on any host. |
| D19 | **All user-facing strings** live in `src/shared/strings/en.ts` (`STRINGS`). ESLint `react/jsx-no-literals` is on for `src/app` and `src/components`. | Brief: English only, one constants layer, i18n-ready. |
| D20 | **PWA:** `app/manifest.ts`, icons, and a hand-written `public/sw.js` that caches **only static assets and an offline page**. It never caches API or page data, because that contains personal data. No PWA library. | Library support for current Next.js bundlers is unreliable. Minimal and safe. |
| D21 | **No public sign-up.** An admin creates staff users (email plus a temporary password shown once) through `services/users`, which uses the Supabase Admin API. Email invites need custom SMTP (LATER). | Supabase's built-in SMTP is heavily rate-limited on the free tier. |
| D23 | **The Supabase Data API (PostgREST) does not expose app tables.** `supabase/config.jsonc` `api.schemas` excludes `public` and `app` (only `graphql_public`, and the `pg_graphql` extension is dropped so GraphQL cannot expose tables). In production, set the same through Dashboard → API settings (a DEPLOYMENT.md step). The browser uses Supabase only for Auth and signed Storage uploads; all data goes through our server. RLS remains as defence in depth. | RLS UPDATE policies cannot express field-level rules such as "only managers may change `assigned_technician_id`". Exposing tables would let a user with a JWT bypass `assertCan` and Zod. |
| D24 | **Grants are explicit.** Supabase grants ALL on new `public` tables to `anon` and `authenticated` by default. M1's first custom migration runs `alter default privileges in schema public revoke all on tables from anon, authenticated` (plus sequences and functions). Every RLS migration also runs `revoke all on <table> from anon, authenticated` and then the exact grants in §5.5. `authenticated` gets `usage on schema app` and `execute` on the `app.*` functions that policies call. | Otherwise "anon gets nothing" and "no DELETE" are false, and policies fail with permission denied. |
| D22 | **Testing:** Vitest unit tests (colocated `*.test.ts`), Vitest integration tests against the **local Supabase stack in Docker** (`tests/integration`, `tests/acceptance`), and Playwright e2e (`tests/e2e`). CI runs all three on GitHub Actions, with Docker available on `ubuntu-latest`. | Docker is installed locally (verified). RLS can only be tested against real Postgres. |

| D27 | **Auth session cookies are httpOnly**; the browser never holds a Supabase session. Direct uploads use signed upload tokens (D15). | Smaller XSS impact, and the browser needs no data access (D23). |
| D25 | **Child rows reference their parent with a composite foreign key `(parent_id, business_id)`** (the parent has `unique (id, business_id)`). Apply this to every tenant-table reference in M2 onwards. | Foreign key checks ignore RLS, so a plain FK would let business A point a row at business B's customer, ticket or role. |
| D26 | **Next.js builds with `--webpack`.** The template's `cacheComponents` / `partialPrefetching` flags are also off, for a separate reason: every staff page is per-user and dynamic, and those flags would require Suspense boundaries around each cookie or data read for no MVP benefit. | Windows Smart App Control blocks Next's native compiler on the dev machine; Turbopack needs it. With webpack, Next uses its official WebAssembly compiler. |
| D28 | **References are pinned beyond the business:** tickets and transitions reference stages by `(stage_id, service_type_id)`; the assigned technician references `memberships (business_id, user_id)`; approvals, notes and record corrections reference rows of the **same ticket**. | The database rejects bad workflow rows and cross-ticket links, even when rows are edited by hand. |
| D29 | **Guard keys and their parameter schemas live in `services/workflow/guard-keys.ts`** (built in M2 for `check-workflow`). The M4 guard registry must implement every key in it. | One list for the validator and the engine. |

---

## 3. Stack

| Concern | Choice | Notes |
|---|---|---|
| Framework | Next.js (App Router) + React + TypeScript `strict` | Check whether the current major uses `middleware.ts` or `proxy.ts` for request interception, and use the current one. |
| UI | Tailwind CSS + shadcn/ui (Radix) + lucide-react icons | Mobile-first. |
| Forms | react-hook-form + `@hookform/resolvers/zod` | The same Zod schema is used on client and server. |
| Validation | Zod, schemas in `src/shared/schemas` | |
| DB | Supabase Postgres, Drizzle ORM (`postgres` driver, `prepare: false` for the pooler) | |
| Auth | Supabase Auth (email + password) via `@supabase/ssr` cookies | |
| Storage | Supabase Storage behind the `StorageProvider` interface | |
| Phone | `libphonenumber-js` | |
| QR | `qrcode` (SVG output) | |
| Image compression | `browser-image-compression` (client) | |
| Dates | `date-fns` + `date-fns-tz` (or `@date-fns/tz`, whichever is current) | |
| Tests | Vitest, Playwright, `@axe-core/playwright` | |
| Scripts | `tsx` (TypeScript scripts, cross-platform; no bash) | The dev machine is Windows. |
| Local DB | `supabase` CLI as a devDependency (`pnpm supabase start`), Docker | |
| CI | GitHub Actions | |
| Hosting (default) | Vercel + Supabase free tiers | See R2 and R3: the free tiers carry commercial-use and pausing limits. |

---

## 4. Folder structure

```
cue-zone/
├─ CLAUDE.md                     # session bootstrap + current status
├─ README.md                     # (M9)
├─ .env.example                  # every env var, no values that are secrets
├─ .gitattributes                # * text=auto eol=lf
├─ .gitignore  .editorconfig  .nvmrc  .prettierrc
├─ package.json  pnpm-lock.yaml  tsconfig.json  next.config.ts  eslint.config.mjs
├─ components.json               # shadcn
├─ drizzle.config.ts             # schema: src/server/db/schema, out: drizzle, schemaFilter: ['public']
├─ vitest.config.ts              # unit (jsdom/node), excludes tests/integration, tests/acceptance
├─ vitest.integration.config.ts  # integration + acceptance, node env, singleFork, needs local Supabase
├─ playwright.config.ts
├─ .github/workflows/ci.yml
├─ docs/
│  ├─ PLAN.md                    # this file
│  └─ DEPLOYMENT.md              # (M9)
├─ supabase/
│  └─ config.jsonc                # local stack only (no migrations here)
├─ drizzle/                      # ALL migrations (generated + custom SQL), committed
├─ scripts/
│  ├─ migrate.ts                 # applies drizzle/ migrations (DIRECT_DATABASE_URL)
│  ├─ db-reset.ts                # supabase db reset (wipes local) → migrate
│  ├─ seed.ts                    # dev seed ONLY (calls services)
│  ├─ provision-business.ts      # CLI: create a business from defaults + its first admin
│  ├─ create-user.ts             # CLI: create a staff user in a business with a role
│  └─ check-workflow.ts          # validates workflow rows (guard keys exist, graph reachable)
├─ public/
│  ├─ icons/  sw.js  offline.html
├─ src/
│  ├─ app/
│  │  ├─ layout.tsx  globals.css  manifest.ts  not-found.tsx  error.tsx
│  │  ├─ (public)/login/page.tsx + actions.ts
│  │  ├─ (public)/t/[token]/page.tsx          # QR landing: staff → redirect, others → status page
│  │  ├─ (staff)/layout.tsx                   # auth gate, nav built with can()
│  │  ├─ (staff)/dashboard/page.tsx
│  │  ├─ (staff)/tickets/page.tsx             # list + search + filter
│  │  ├─ (staff)/tickets/new/page.tsx         # intake
│  │  ├─ (staff)/tickets/[id]/page.tsx        # detail, stage panel, timeline
│  │  ├─ (staff)/tickets/[id]/label/page.tsx  # print page
│  │  ├─ (staff)/tickets/actions.ts           # thin server actions → services
│  │  ├─ (staff)/customers/page.tsx  [id]/page.tsx  actions.ts
│  │  ├─ (staff)/admin/users/…  admin/service-types/…  admin/label-presets/…  admin/settings/…
│  │  └─ api/
│  │     ├─ health/route.ts
│  │     └─ v1/tickets/route.ts  v1/tickets/[id]/route.ts   # session-auth read API (agent API pattern)
│  ├─ server/
│  │  ├─ env.ts                  # Zod-validated env; import only on the server
│  │  ├─ db/
│  │  │  ├─ client.ts            # postgres-js + drizzle (privileged); imported ONLY by with-actor.ts/system.ts
│  │  │  ├─ with-actor.ts        # withActor(), currentTx() via AsyncLocalStorage
│  │  │  ├─ system.ts            # withSystem() — restricted import (D4)
│  │  │  └─ schema/              # one file per area, index.ts re-exports
│  │  ├─ auth/
│  │  │  ├─ supabase.ts          # server/client/admin Supabase clients
│  │  │  └─ actor.ts             # getActorContext() — cached per request
│  │  ├─ lib/                    # errors.ts, logger.ts, redact.ts, ids.ts, clock.ts, action-result.ts, ip.ts
│  │  └─ services/               # ONE FOLDER PER MODULE — see §9
│  │     ├─ tenancy/  permissions/  users/  customers/  tickets/  workflow/
│  │     ├─ records/  notes/  photos/  storage/  audit/  events/
│  │     ├─ notifications/  qr/  labels/  search/  ratelimit/
│  ├─ shared/                    # isomorphic (client + server), no server imports
│  │  ├─ strings/en.ts           # STRINGS (all UI text)
│  │  ├─ schemas/                # Zod schemas per module
│  │  ├─ permissions/            # can.ts, keys.ts (PERMISSIONS const), types.ts
│  │  ├─ domain/                 # enums.ts, phone.ts, money.ts, ticket-number.ts, dates.ts
│  │  └─ types/
│  ├─ components/
│  │  ├─ ui/                     # shadcn generated
│  │  └─ app/                    # Can.tsx, AppShell, TicketTimeline, StagePanel, PhotoUploader, …
│  └─ lib/                       # client-only utils: cn.ts, compress-image.ts
└─ tests/
   ├─ fixtures/                  # makeBusiness(), makeUser(role), makeTicket(), actorFor()
   ├─ integration/               # *.int.test.ts per module
   ├─ acceptance/                # one file per brief acceptance test (§13)
   ├─ architecture/              # grep-based rule tests
   └─ e2e/                       # Playwright *.spec.ts
```

Import rules (enforced with ESLint `no-restricted-imports` plus `tests/architecture`):
- `src/app/**` and `src/components/**` may import `src/server/services/*/index.ts` (server code only), `src/shared/**`, and `src/lib/**`. They must **not** import `src/server/db/**` or any service internals.
- A service may import another service only through that service's `index.ts`.
- `src/shared/**` must not import anything from `src/server/**`.
- Path alias: `@/*` → `src/*`.

---

## 5. Data model

### 5.1 Conventions (every table unless stated)
- `id uuid primary key default gen_random_uuid()`
- `business_id uuid not null references businesses(id)`, plus an index starting with `business_id`
- `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()` (trigger `app.touch_updated_at`)
- `created_by uuid null references auth.users(id)` (null = system)
- `deleted_at timestamptz null` only where soft delete is listed. Every query filters `deleted_at is null`.
- Append-only tables (D12) have no `updated_at` and no `deleted_at`.
- Enum types are Postgres enums declared in Drizzle (`pgEnum`). Their values are mirrored in `src/shared/domain/enums.ts`.
- Reference `auth.users` through Drizzle's Supabase helper (`authUsers` from `drizzle-orm/supabase`) if the pinned version has it. Otherwise declare a minimal `pgSchema('auth').table('users', { id })`, which `schemaFilter: ['public']` keeps drizzle-kit from managing.

### 5.2 Enums
| enum | values |
|---|---|
| `perm_scope` | `all`, `assigned` |
| `actor_type` | `staff`, `system`, `ai`, `agent` |
| `ticket_priority` | `low`, `normal`, `high`, `urgent` |
| `hold_reason` | `waiting_parts`, `waiting_customer`, `other` |
| `ticket_resolution` | `repaired`, `returned_unrepaired`, `cancelled` |
| `approval_decision` | `approved`, `rejected` |
| `test_outcome` | `passed`, `failed` |
| `transition_kind` | `forward`, `back`, `cancel`, `reopen` |
| `photo_kind` | `intake`, `inspection`, `repair`, `handover`, `other` |
| `preferred_language` | `en`, `ar`, `hi` |
| `custom_field_type` | `text`, `number`, `date`, `boolean`, `select` |
| `history_event` | `created`, `stage_changed`, `hold_set`, `hold_released`, `closed`, `reopened`, `assigned` |

### 5.3 Tables

**Tenancy and access**

`businesses` (global: it is the tenant)
| column | type | notes |
|---|---|---|
| id | uuid pk | |
| name | text not null | |
| slug | text not null unique | |
| ticket_prefix | text not null default 'QZ' | `^[A-Z]{1,5}$` |
| timezone | text not null | IANA, e.g. `Asia/Dubai` |
| currency | char(3) not null | ISO 4217 |
| default_country | char(2) not null | ISO 3166, for phone parsing |
| settings | jsonb not null default '{}' | Zod: `BusinessSettingsSchema` (§10.3) |
| branding | jsonb not null default '{}' | Zod: `BrandingSchema` (§10.3) |
| feature_flags | jsonb not null default '{}' | Zod: `FeatureFlagsSchema` (§10.3) |
| created_at, updated_at, deleted_at | | soft delete |

`business_counters`: pk `(business_id, key)`, `value bigint not null default 0`. Used for ticket numbers (`key = 'ticket'`).

`memberships`: a user in a business.
| column | type | notes |
|---|---|---|
| id | uuid pk | |
| business_id | uuid fk | |
| user_id | uuid fk auth.users | |
| display_name | text not null | |
| email | text not null | copied for listing (staff, not customers) |
| is_active | boolean not null default true | deactivated = cannot log in to this business |
| must_change_password | boolean not null default true | |
| created_at, updated_at, created_by | | |
unique `(business_id, user_id)`; index `(user_id)`.

`permissions` (global catalog, inserted by a custom migration)
| key text pk | description text not null | allowed_scopes perm_scope[] not null |

`roles`: `id, business_id, key text, name text, is_system boolean default false, created_at, updated_at`. Unique `(business_id, key)`. System keys: `admin`, `manager`, `reception`, `technician`.

`member_roles`: `id, business_id, membership_id fk, role_id fk, created_at, created_by`. Unique `(membership_id, role_id)`. (The schema allows several roles per member. The MVP UI assigns one.)

`role_permissions`: `id, business_id, role_id fk, permission_key fk permissions(key), scope perm_scope not null, created_at`. Unique `(role_id, permission_key)`.

**Configuration**

`label_presets`
| column | type | notes |
|---|---|---|
| id, business_id | | |
| name | text not null | |
| width_mm, height_mm, qr_size_mm | numeric(6,2) not null | check `qr_size_mm <= least(width_mm, height_mm)`, all > 0 |
| fields | text[] not null | subset of `LABEL_FIELDS`: `ticket_number`, `item_summary`, `item_identifier`, `received_date`, `expected_date`, `business_name`, `business_phone`, `customer_name` |
| is_default | boolean not null default false | |
| created_at, updated_at, created_by, deleted_at | | soft delete |

`service_types`
| column | type | notes |
|---|---|---|
| id, business_id | | |
| key | text not null | unique `(business_id, key)` |
| name | text not null | |
| item_identifier_label | text not null | e.g. "Serial number", "Plate number" (data, shown in UI) |
| label_preset_id | uuid fk label_presets not null | |
| is_active | boolean not null default true | |
| created_at, updated_at, created_by, deleted_at | | |

`workflow_stages`
| column | type | notes |
|---|---|---|
| id, business_id | | |
| service_type_id | uuid fk | |
| key | text not null | unique `(service_type_id, key)` |
| name | text not null | staff label |
| public_label | text not null | customer-facing label for the status page |
| position | int not null | ordering for display |
| is_initial | boolean not null default false | exactly one per service type (partial unique index) |
| is_terminal | boolean not null default false | no outgoing transitions except `reopen` |
| closes_on_enter | boolean not null default false | entering sets `closed_at` (Cancelled) |
| closable | boolean not null default false | ticket can be closed by `completeTicket` in this stage (Handover) |
| close_guards | jsonb not null default '[]' | guards that must pass to close (`handover_recorded`) |
| allows_hold | boolean not null default false | |
| created_at, updated_at | | |

`workflow_transitions`
| column | type | notes |
|---|---|---|
| id, business_id | | |
| service_type_id | uuid fk | |
| from_stage_id, to_stage_id | uuid fk workflow_stages | unique `(service_type_id, from_stage_id, to_stage_id)` |
| kind | transition_kind not null | |
| label | text not null | button text (data) |
| allowed_role_keys | text[] not null | role keys (matched against actor.roleKeys) |
| guards | jsonb not null default '[]' | `[{ "key": string, "params"?: object }]` |
| requires_reason | boolean not null default false | |
| sets_resolution | ticket_resolution null | |
| allowed_while_on_hold | boolean not null default false | |
| is_active | boolean not null default true | |
| created_at, updated_at | | |

`custom_field_definitions` (table only; UI LATER)
`id, business_id, service_type_id null fk, entity text not null default 'ticket', key text, label text, type custom_field_type, options jsonb default '[]', is_required boolean default false, position int, is_active boolean default true, created_at, updated_at`. `unique nulls not distinct (business_id, service_type_id, entity, key)` (Postgres 15+; write it in the custom SQL migration if Drizzle can't express it). Values live in `tickets.custom_fields`, validated by `services/tickets` against active definitions; MVP has no definitions, so `{}`.

**Customers and tickets**

`customers`
| column | type | notes |
|---|---|---|
| id, business_id | | |
| full_name | text not null | |
| phone_e164 | text not null | check `^\+[1-9]\d{6,14}$`; unique `(business_id, phone_e164) where deleted_at is null` |
| email | text null | |
| preferred_language | preferred_language not null default 'en' | |
| recording_consent | boolean not null default false | |
| recording_consent_at | timestamptz null | set when the flag changes to true |
| created_at, updated_at, created_by, deleted_at | | |
indexes: `(business_id, phone_e164)`, `(business_id, lower(full_name))`.

`tickets`
| column | type | notes |
|---|---|---|
| id, business_id | | |
| seq | bigint not null | from `business_counters` |
| ticket_number | text not null | `{prefix}-{lpad(seq,6,'0')}`; unique `(business_id, ticket_number)` |
| customer_id | uuid fk customers not null | |
| service_type_id | uuid fk not null | immutable after insert (trigger) |
| stage_id | uuid fk workflow_stages not null | **engine-only** |
| priority | ticket_priority not null default 'normal' | |
| item_type | text not null | e.g. "Laptop", "Sedan" |
| item_brand | text null | |
| item_model | text null | |
| item_identifier | text null | serial or plate |
| item_condition_notes | text null | |
| problem_description | text not null | |
| expected_date | date null | business-local date |
| assigned_technician_id | uuid null fk auth.users | must be an active member with the technician role (service check) |
| on_hold | boolean not null default false | **engine-only** |
| hold_reason | hold_reason null | **engine-only** |
| hold_note | text null | **engine-only** |
| hold_since | timestamptz null | **engine-only** |
| resolution | ticket_resolution null | **engine-only** |
| closed_at | timestamptz null | **engine-only** |
| qr_token_version | int not null default 1 | changed only by `services/qr` |
| qr_revoked_at | timestamptz null | changed only by `services/qr` |
| custom_fields | jsonb not null default '{}' | |
| version | int not null default 1 | optimistic concurrency; +1 on every update |
| created_at, updated_at, created_by, deleted_at | | |
indexes: `(business_id, stage_id) where closed_at is null and deleted_at is null`, `(business_id, assigned_technician_id)`, `(business_id, customer_id)`, `(business_id, created_at desc, id)`, `(business_id, expected_date) where closed_at is null`, `(business_id, seq)`.

`ticket_photos`: `id, business_id, ticket_id fk, kind photo_kind, storage_path text unique, content_type text, size_bytes int, width int, height int, caption text null, created_at, created_by, deleted_at`.

**Stage records (append-only, D12)**: each has `id, business_id, ticket_id fk, created_at, created_by, supersedes_id null fk self`.
| table | extra columns |
|---|---|
| `inspections` | `findings text not null` |
| `estimates` | `amount_minor bigint not null check >= 0`, `currency char(3) not null`, `notes text null` |
| `approvals` | `estimate_id uuid fk estimates not null`, `decision approval_decision not null`, `decided_by_name text not null` (the customer or a representative), `decided_at timestamptz not null` |
| `repair_entries` | `notes text not null` |
| `test_results` | `outcome test_outcome not null`, `notes text null` |
| `handovers` | `collected_by_name text not null`, `collected_at timestamptz not null`, `notes text null` |
"Recorded by" = `created_by`. The *current* record of a type is the newest row for the ticket that no other row supersedes.

**Notes, history, audit, events**

`notes` (append-only): `id, business_id, ticket_id fk, body text not null (1..5000), is_internal boolean not null default true, author_type actor_type not null, author_user_id uuid null, supersedes_id uuid null fk notes, created_at`. A correction inserts a new row with `supersedes_id`. The UI shows the latest version with an "edited" marker and the history on demand.

`ticket_history` (append-only): `id, business_id, ticket_id, event history_event, from_stage_id null, to_stage_id null, transition_id null, reason text null, data jsonb default '{}', actor_type, actor_user_id null, idempotency_key text null, occurred_at timestamptz default now()`. Unique `(business_id, idempotency_key) where idempotency_key is not null`. Index `(ticket_id, occurred_at)`.

`audit_log` (append-only): `id, business_id, actor_type, actor_user_id null, action text (e.g. 'ticket.update'), entity_type text, entity_id uuid, before jsonb null, after jsonb null, request_id text null, occurred_at`. `before` and `after` pass through `redactForAudit()`, which masks phones (`+97150*****67`) and drops `custom_fields` values flagged sensitive (LATER). Index `(business_id, entity_type, entity_id, occurred_at)`.

`events`: `id, business_id, type text, aggregate_type text, aggregate_id uuid, payload jsonb not null, actor_type, actor_user_id null, occurred_at, dispatched_at timestamptz null, attempts int default 0, last_error text null`. Index `(dispatched_at) where dispatched_at is null`. Payloads never contain phone or email.

`notification_log`: `id, business_id, channel text, template_key text, recipient_customer_id uuid null, status text ('logged'|'sent'|'failed'), provider text, payload_redacted jsonb, created_at`.

**Global utility**

`rate_limit_buckets` (global, D6): `key text pk, window_start timestamptz not null, count int not null`. Access only via `app.rate_limit_hit(key text, max int, window_seconds int) returns boolean` (SECURITY DEFINER, atomic upsert). Old rows are deleted opportunistically (1% of calls) where `window_start < now() - interval '1 day'`.

### 5.4 SQL functions (schema `app`, not exposed through PostgREST)
| function | behaviour |
|---|---|
| `app.current_business_id() returns uuid` | SECURITY DEFINER, STABLE. If `current_setting('app.business_id', true)` is set **and** `auth.uid()` has an active membership there, return it. Otherwise, if `auth.uid()` has exactly one active membership, return that. Otherwise null (so every policy is false). |
| `app.perm_scope(perm text) returns perm_scope` | SECURITY DEFINER, STABLE. The widest scope that the current user's roles in the current business grant for `perm`, or null. |
| `app.can_read_ticket(ticket_id uuid) returns boolean` | `perm_scope('ticket.read') = 'all'`, or (`= 'assigned'` and `tickets.assigned_technician_id = auth.uid()`), within the current business. |
| `app.can_read_customer(customer_id uuid) returns boolean` | SECURITY DEFINER (avoids RLS recursion through `tickets`). True when `perm_scope('customer.read') = 'all'`, or `= 'assigned'` and a non-deleted ticket of that customer in the current business is assigned to `auth.uid()`. Always limited to the current business. |
| `app.next_ticket_seq() returns bigint` | Next number of the **current** business (no argument, so no user can bump another business's counter). `insert … on conflict do update set value = value + 1 returning value`. |
| `app.touch_updated_at()` | trigger |
| `app.forbid_update_delete()` | trigger for append-only tables |
| `app.guard_ticket_engine_columns()` | SECURITY DEFINER. BEFORE INSERT: `stage_id` must be the service type's `is_initial` stage, and the hold, `closed_at` and `resolution` columns must be at their defaults. BEFORE UPDATE: raises `QZ_IMMUTABLE` if `business_id`, `service_type_id`, `seq` or `ticket_number` change, and `QZ_ENGINE_ONLY` if stage, hold, resolution or closing change without `current_setting('qz.engine') = 'on'`. |
| `app.rate_limit_hit(...)` | see above |

### 5.5 RLS policies
All tables: `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` (see the M1 BYPASSRLS check). Per D24: `revoke all … from anon, authenticated`, then grant only what is listed below. `anon` gets nothing on any table. No DELETE grant anywhere (soft delete instead).

**RETURNING rule:** `INSERT … RETURNING` and `UPDATE … RETURNING` require the row to pass the SELECT policy too. `audit.record`, `events.emit` and `notification_log` writes therefore **never use `.returning()`**. They generate the uuid in code (`crypto.randomUUID()`) when the id is needed.

| table | SELECT | INSERT | UPDATE |
|---|---|---|---|
| businesses | `id = app.current_business_id()` | none | `id = current_business_id() and perm_scope('business.settings.manage') is not null` |
| business_counters | same business | same business | same business |
| memberships | same business | `perm_scope('user.manage')` | `perm_scope('user.manage')` |
| permissions | `true` (catalog) | none | none |
| roles, member_roles, role_permissions | same business | `perm_scope('user.manage')` | `perm_scope('user.manage')` |
| label_presets, service_types | same business | `perm_scope('label_preset.manage')` / `('service_type.manage')` | same |
| workflow_stages, workflow_transitions, custom_field_definitions | same business | `perm_scope('workflow.manage')` | same |
| customers | same business and `app.can_read_customer(id)` | `perm_scope('customer.create')` | `perm_scope('customer.update')` |
| tickets | same business and the `ticket.read` scope rule written on the row (`all`, or `assigned` and `assigned_technician_id = auth.uid()`) | same business and `perm_scope('ticket.create')` | same read rule (fine-grained rules in services + engine trigger) |
| ticket_photos (UPDATE granted on `deleted_at` only), inspections, estimates, approvals, repair_entries, test_results, handovers, notes, ticket_history | same business and `app.can_read_ticket(ticket_id)` | same business and `app.can_read_ticket(ticket_id)` | photos only (soft delete); others none |
| audit_log | same business and `perm_scope('audit.read')` | same business | none |
| events, notification_log | same business and `perm_scope('audit.read')` | same business | none (the dispatcher updates `dispatched_at` via `withSystem`; a trigger allows only dispatch columns to change) |
| rate_limit_buckets | none (function only) | none | none |
| storage.objects (bucket `ticket-photos`) | path segment 1 = current business **and** `app.can_read_ticket(segment 2)` | none (signed upload URLs only) | none |

"Same business" = `business_id = app.current_business_id()`. Inserts and updates also carry `WITH CHECK (business_id = app.current_business_id())`.

Technicians read only the customers of tickets assigned to them, including phone and email, so they can contact the customer (Q12). Because `INSERT … RETURNING` must pass the SELECT policy, customer creators need `customer.read` scope `all` (true for admin, manager, reception).

---

## 6. Roles and permissions

### 6.1 Permission catalog (`src/shared/permissions/keys.ts` = migration contents)
| key | meaning |
|---|---|
| `business.settings.manage` | edit business settings, branding, feature flags |
| `user.manage` | create, deactivate and assign roles to staff |
| `service_type.manage` | create and edit service types, pick label preset |
| `label_preset.manage` | create and edit label presets |
| `workflow.manage` | edit stages and transitions (no UI in MVP; scripts/SQL) |
| `audit.read` | read the audit log |
| `dashboard.view` | see the dashboard (counts follow `ticket.read` scope) |
| `customer.read` / `customer.create` / `customer.update` | customers (`customer.read` allows scope `all` or `assigned`) |
| `ticket.read` / `ticket.create` / `ticket.update` | tickets (update = item, problem, priority, expected date) |
| `ticket.assign` | assign or unassign a technician |
| `ticket.transition` | use the workflow engine (transition row's `allowed_role_keys` must also match) |
| `ticket.hold` | set or release on-hold |
| `ticket.reopen` | use `reopen` transitions |
| `inspection.record` / `estimate.create` / `approval.record` / `repair.record` / `test.record` / `handover.record` | stage records |
| `note.create` / `note.read_internal` | notes |
| `photo.upload` | photos |
| `qr.manage` | regenerate or revoke a QR tag |
| `label.print` | open the label print page |

### 6.2 Default matrix (`all` = A, `assigned` = S, — = none). Seeded per business by `provisionBusiness`.
| permission | admin | manager | reception | technician |
|---|---|---|---|---|
| business.settings.manage, user.manage, service_type.manage, label_preset.manage, workflow.manage | A | — | — | — |
| audit.read | A | A | — | — |
| dashboard.view | A | A | A | S |
| customer.read | A | A | A | S |
| customer.create, customer.update | A | A | A | — |
| ticket.read | A | A | A | S |
| ticket.create, ticket.update | A | A (Q11) | A | — |
| ticket.assign, ticket.reopen | A | A | — | — |
| ticket.transition, ticket.hold | A | A | A | S |
| inspection.record, repair.record, test.record | A | A | — | S |
| estimate.create | A | A | — (Q10) | S |
| approval.record, handover.record | A | A | A | — |
| note.create, note.read_internal, photo.upload | A | A | A | S |
| qr.manage, label.print | A | A | A | — |

### 6.3 `can()` contract
```ts
// src/shared/permissions/can.ts (pure, isomorphic)
export type PermissionKey = typeof PERMISSIONS[number]['key'];
export type Scope = 'all' | 'assigned';
export type PermissionMap = Readonly<Record<PermissionKey, Scope | undefined>>;
export type Resource =
  | { type: 'ticket'; assignedTechnicianId: string | null }
  | { type: 'none' };
export interface PermissionSubject { userId: string | null; permissions: PermissionMap }

export function can(subject: PermissionSubject, action: PermissionKey, resource: Resource = { type: 'none' }): boolean;
// scope 'all' → true; scope 'assigned' → resource.type==='ticket' && resource.assignedTechnicianId===subject.userId;
// For list queries (no single resource), services use scopeOf(subject, action) to add the WHERE clause.
// The /customers list, search and nav entry require scopeOf(subject, 'customer.read') === 'all'.
// A technician sees name, phone and email on the assigned ticket's detail page only.
export function scopeOf(subject: PermissionSubject, action: PermissionKey): Scope | null;
// Navigation and list pages use scopeOf(...) !== null: can() without a resource is false for 'assigned'.

// src/server/services/permissions/index.ts
export function assertCan(actor: ActorContext, action: PermissionKey, resource?: Resource): void; // throws ForbiddenError
export async function loadPermissionMap(userId: string, businessId: string): Promise<PermissionMap>;
```
UI: a page gets `permissions` from `getActorContext()` and passes a serialisable `PermissionSubject` to `<Can action=… resource=…>` or calls `can()`. **Never** use `roleKeys.includes(...)` outside `services/workflow` (transition role matching) and `services/users`. An architecture test enforces this.

---

## 7. Workflow engine

### 7.1 Default stages (per service type, both seeded service types)
| key | name | public_label | pos | initial | terminal | closes_on_enter | closable | allows_hold |
|---|---|---|---|---|---|---|---|---|
| `intake` | Intake | Received | 1 | ✔ | | | | |
| `inspection` | Inspection | Being inspected | 2 | | | | | ✔ |
| `estimate` | Estimate | Preparing estimate | 3 | | | | | |
| `approval` | Approval | Waiting for your approval | 4 | | | | | ✔ |
| `repair` | Repair | In repair | 5 | | | | | ✔ |
| `testing` | Testing | Quality check | 6 | | | | | |
| `handover` | Handover | Ready for collection | 7 | | ✔ | | ✔ (`close_guards: [handover_recorded]`) | |
| `cancelled` | Cancelled | Cancelled | 8 | | ✔ | ✔ | | |

The staff and public labels above are defaults; they become data at provisioning. The closed-state public label ("Collected", "Returned without repair", "Cancelled") comes from `resolution` via `STRINGS.status.resolution.*`.

### 7.2 Default transitions
Roles: A = admin, M = manager, R = reception, T = technician.

| # | from → to | kind | label | roles | guards | reason | sets_resolution | while on hold |
|---|---|---|---|---|---|---|---|---|
| 1 | intake → inspection | forward | Start inspection | A M R | `technician_assigned` (Q15) | | | |
| 2 | inspection → estimate | forward | Inspection done | A M T | `inspection_recorded` | | | |
| 3 | estimate → approval | forward | Send for approval | A M R T | `estimate_exists` | | | |
| 4 | approval → repair | forward | Approved: start repair | A M R | `approval_is {decision: approved}` | | | |
| 5 | approval → handover | forward | Rejected: return item | A M R | `approval_is {decision: rejected}` | | `returned_unrepaired` | |
| 6 | repair → testing | forward | Repair done | A M T | `repair_recorded` | | | |
| 7 | testing → repair | back | Test failed: back to repair | A M T | `latest_test_is {outcome: failed}` | | | |
| 8 | testing → handover | forward | Test passed | A M T | `latest_test_is {outcome: passed}` | | `repaired` | |
| 9 | intake → cancelled | cancel | Cancel ticket | A M R | — | ✔ | `cancelled` | ✔ |
| 10 | inspection → cancelled | cancel | Cancel ticket | A M R | — | ✔ | `cancelled` | ✔ |
| 11 | estimate → cancelled | cancel | Cancel ticket | A M R | — | ✔ | `cancelled` | ✔ |
| 12 | approval → cancelled | cancel | Cancel ticket | A M R | — (covers "rejected → cancelled" and plain cancel) | ✔ | `cancelled` | ✔ |
| 13 | repair → cancelled | cancel | Cancel ticket | A M | — | ✔ | `cancelled` | ✔ |
| 14 | testing → cancelled | cancel | Cancel ticket | A M | — | ✔ | `cancelled` | ✔ |
| 15 | handover → inspection | reopen | Reopen | A M | `ticket_closed` | ✔ | clears | |
| 16 | cancelled → intake | reopen | Reopen | A M | `ticket_closed` | ✔ | clears | |

Exactly 16 rows per service type. The unique key is `(service_type_id, from_stage_id, to_stage_id)`.
Note: transitions 1–14 never apply to a closed ticket (engine step 7). Transitions 15–16 apply only to a closed ticket (`ticket_closed` guard). A ticket waiting in `handover` (not yet collected) has no outgoing transition until the handover is recorded (Q28).

Closing: in `handover`, `completeTicket` (called by `records.recordHandover`) checks `close_guards` and sets `closed_at`. `resolution` was already set by transition 5 or 9.

```mermaid
stateDiagram-v2
  [*] --> intake
  intake --> inspection
  inspection --> estimate
  estimate --> approval
  approval --> repair: approved
  approval --> handover: rejected (returned_unrepaired)
  repair --> testing
  testing --> repair: failed
  testing --> handover: passed (repaired)
  intake --> cancelled
  inspection --> cancelled
  estimate --> cancelled
  approval --> cancelled
  repair --> cancelled
  testing --> cancelled
  handover --> inspection: reopen (closed)
  cancelled --> intake: reopen
```

### 7.3 Guard registry (`services/workflow/guards.ts`)
```ts
type GuardContext = { tx: Tx; ticket: TicketRow; actor: ActorContext; input: TransitionInput };
type GuardResult = { ok: true } | { ok: false; code: string; message: string }; // message from STRINGS
type Guard = { paramsSchema: z.ZodTypeAny; check(ctx: GuardContext, params: unknown): Promise<GuardResult> };
export const GUARDS: Record<string, Guard>;
```
| key | params | passes when |
|---|---|---|
| `technician_assigned` | — | `ticket.assigned_technician_id` is not null |
| `inspection_recorded` | — | the ticket has ≥1 current inspection |
| `estimate_exists` | — | the ticket has ≥1 current estimate |
| `approval_is` | `{decision}` | the latest approval (on the latest estimate) has `decision` |
| `repair_recorded` | — | ≥1 repair entry created since the ticket last entered `repair` |
| `latest_test_is` | `{outcome}` | the newest test result created since the ticket last entered `testing` has `outcome` |
| `handover_recorded` | — | ≥1 handover created since the ticket last entered `handover` |
| `ticket_closed` | — | `closed_at` is not null |

"Since the ticket last entered stage X" = after the `occurred_at` of the newest `ticket_history` row with `to_stage_id = X`. This makes repair → testing → repair loops behave correctly.

`scripts/check-workflow.ts` (also run as an integration test) checks, for every business and service type: every guard key exists, every guard's params parse, exactly one initial stage, every non-terminal stage reachable from initial, every terminal stage has no outgoing non-reopen transition, and every role key exists in `roles`.

### 7.4 Engine public interface (`services/workflow/index.ts`)
```ts
export interface TransitionInput {
  ticketId: string;
  toStageKey: string;
  expectedFromStageKey: string;     // refuse if the ticket moved meanwhile
  expectedVersion?: number;          // optional optimistic lock
  reason?: string;
  idempotencyKey?: string;           // same key → return the first result, no second write
}
export type TransitionResult = { ticket: TicketSummary; historyId: string; replayed: boolean };

export function transition(actor: ActorContext, input: TransitionInput): Promise<TransitionResult>;
export function getAvailableTransitions(actor: ActorContext, ticketId: string): Promise<AvailableTransition[]>;
//   AvailableTransition = { transitionId, toStageKey, label, kind, requiresReason, enabled: boolean, blockedBy: GuardFailure[] }
//   UI renders stage buttons ONLY from this. No stage logic in the UI.
export function setHold(actor: ActorContext, i: { ticketId: string; reason: HoldReason; note?: string; expectedVersion: number }): Promise<TicketSummary>;
export function releaseHold(actor: ActorContext, i: { ticketId: string; expectedVersion: number }): Promise<TicketSummary>;
export function completeTicket(actor: ActorContext, i: { ticketId: string }): Promise<TicketSummary>; // closable stage + close_guards
export function initialStageId(serviceTypeId: string): Promise<string>;   // used by tickets.create
export function recordCreated(ticketId: string): Promise<void>;          // writes 'created' history; used by tickets.create
```
All functions run inside `withActor`. If a transaction is already open (AsyncLocalStorage), they join it, so `records.recordApproval` can write the approval **and** transition atomically.

### 7.5 `transition()` algorithm (one transaction)
1. Validate the input (Zod). If `idempotencyKey` exists in `ticket_history`, return the stored result with `replayed: true`.
2. `SELECT … FOR UPDATE` the ticket (RLS applies). Not found → `NotFoundError`.
3. `assertCan(actor, 'ticket.transition', ticketResource)`. For `kind = reopen`, also `assertCan('ticket.reopen')`.
4. Current stage key ≠ `expectedFromStageKey`, or the version doesn't match → `ConflictError('QZ_STALE')`.
5. Find the active transition `(service_type, from = current, to = target)`. None → `WorkflowError('QZ_ILLEGAL_TRANSITION')`.
6. `actor.roleKeys ∩ allowed_role_keys = ∅` → `ForbiddenError('QZ_ROLE_NOT_ALLOWED')`.
7. Ticket closed and kind ≠ reopen → `WorkflowError('QZ_TICKET_CLOSED')`. On hold and `!allowed_while_on_hold` → `WorkflowError('QZ_ON_HOLD')`.
8. `requires_reason` and an empty reason → `ValidationError`.
9. Run every guard. Any failure → `WorkflowError('QZ_GUARD_FAILED', { failures })`.
10. `SET LOCAL qz.engine = 'on'`. Update the ticket: `stage_id`; `resolution` (from `sets_resolution`, or cleared on reopen); `closed_at` (now() if the target `closes_on_enter`, null on reopen); clear the hold when leaving the stage (on_hold=false); `version + 1`. Then `SET LOCAL qz.engine = 'off'`.
11. Insert `ticket_history` (`stage_changed`; plus `closed` or `reopened` rows when applicable). The `idempotency_key` goes **only** on the `stage_changed` row. The extra rows have a null key, so the unique index never collides.
12. `audit.record(…'ticket.transition'…)`.
13. `events.emit('ticket.stage_changed', {ticketId, from, to, transitionId, resolution})`, plus `ticket.closed` or `ticket.reopened` when applicable.
14. After commit, `events.dispatchPending()`.

`setHold` and `releaseHold`: `assertCan('ticket.hold')`, the stage must have `allows_hold`, the ticket must not be closed, check the version, use the engine flag, write `hold_set`/`hold_released` history, audit, and event `ticket.hold_changed`.

---

## 8. Request flow, DB access and errors

### 8.1 `ActorContext`
```ts
// src/server/services/permissions/types.ts (re-exported from index)
export interface ActorContext {
  kind: 'user' | 'system' | 'agent';
  userId: string | null;          // auth.users.id for 'user'
  businessId: string;
  roleKeys: readonly string[];
  permissions: PermissionMap;
  requestId: string;
}
```
`getActorContext()` (`src/server/auth/actor.ts`, wrapped in React `cache()`): Supabase `auth.getUser()` → active membership → roles → permission map. No session → redirect to `/login`. A membership with `must_change_password` → redirect to `/account/password`. `tryGetActorContext()` does the same but returns `null` instead of redirecting (used by `/t/[token]` and API routes).

### 8.2 DB helpers
```ts
withActor<T>(actor: ActorContext, fn: (tx: Tx) => Promise<T>): Promise<T>
// opens tx (or joins the active one), runs:
//   select set_config('request.jwt.claims', '{"sub":"<userId>","role":"authenticated"}', true);
//   select set_config('app.business_id', '<businessId>', true);
//   set local role authenticated;
withUser<T>(userId, fn): Promise<T>                    // RLS applies; used at login, before the business is known
withSystem<T>(fn: (tx: Tx) => Promise<T>): Promise<T>  // privileged, restricted import (D4)
currentTx(): Tx | undefined
```
An `actor.kind === 'agent'` (LATER) runs exactly like `user`, with a dedicated service-account user id.

### 8.3 Errors and action results
`src/server/lib/errors.ts`: `AppError(code, message, details?)` → `ValidationError`, `ForbiddenError`, `NotFoundError`, `ConflictError`, `WorkflowError`, `RateLimitError`. Messages come from `STRINGS.errors`.
Server actions and route handlers wrap service calls with `toActionResult(fn)`, which returns `{ ok: true, data } | { ok: false, error: { code, message, fieldErrors? } }`. Unknown errors are logged (redacted) and returned as `QZ_INTERNAL`. Route handlers map codes to HTTP status: Validation 422, Forbidden 403, NotFound 404, Conflict 409, Workflow 409, RateLimit 429.

### 8.4 Logging and redaction
`logger.{debug,info,warn,error}(msg, ctx)` writes JSON lines. Before output, `redact()` masks:
- keys named `phone`, `phone_e164`, `phoneE164`, `email`, `password`, `token`, `authorization`, `cookie`
- any string matching E.164 or a long digit run (`\+?\d[\d\s-]{7,}`)

Never log request bodies. A unit test covers `redact()`. An architecture test forbids `console.log` in `src/` (except `logger.ts`).

### 8.5 Service function template
```ts
export async function updateTicket(actor: ActorContext, raw: unknown): Promise<TicketDetail> {
  const input = UpdateTicketSchema.parse(raw);                         // shared Zod
  return withActor(actor, async (tx) => {
    const before = await repo.getForUpdate(tx, actor.businessId, input.id);   // NotFound if null
    assertCan(actor, 'ticket.update', ticketResource(before));
    if (before.version !== input.expectedVersion) throw new ConflictError('QZ_STALE');
    const after = await repo.update(tx, actor.businessId, input);
    await audit.record(tx, actor, 'ticket.update', 'ticket', after.id, before, after);
    await events.emit(tx, actor, 'ticket.updated', 'ticket', after.id, { fields: changedKeys(before, after) });
    return toTicketDetail(after);
  });
}
```

---

## 9. Modules (public interfaces)

Every module folder has `index.ts` (its public API, the **only** importable file), `README.md` (purpose, public functions, events emitted and consumed, tables owned), and internal files (`*.repo.ts`, `*.service.ts`, `*.dto.ts`). Every function below takes `actor: ActorContext` first unless marked *(system)*.

| module | owns tables | public functions (summary) | emits |
|---|---|---|---|
| `tenancy` | businesses, business_counters | `provisionBusiness(input)` *(system)*, `getBusiness(actor)`, `getSettings(actor)`, `updateSettings(actor, input)`, `getBranding(businessId)`, `isFeatureEnabled(businessId, flag)`, `nextTicketNumber(tx, businessId)` | `business.updated` |
| `permissions` | permissions, roles, member_roles, role_permissions | `assertCan`, `loadPermissionMap`, `listRoles(actor)`, re-exports `can`, `scopeOf`, `ActorContext` | — |
| `users` | memberships | `listStaff(actor)`, `createStaffUser(actor, {email, displayName, roleKey})` → returns the one-time temp password, `setRole(actor, …)`, `deactivate(actor, …)`, `listTechnicians(actor)`, `changeOwnPassword(actor, …)` | `user.created`, `user.updated` |
| `customers` | customers | `createCustomer`, `updateCustomer`, `getCustomer`, `findByPhone(actor, phoneInput)` (normalises), `searchCustomers(actor, {q})`, `listCustomerTickets(actor, customerId)` | `customer.created`, `customer.updated` |
| `tickets` | tickets | `createTicket(actor, IntakeInput)` (optionally creates the customer and sets the initial stage via workflow), `getTicket` → `TicketDetail`, `updateTicket`, `assignTechnician`, `getTimeline(actor, id)` (merges history, notes, records, photos) | `ticket.created`, `ticket.updated`, `ticket.assigned` |
| `workflow` | workflow_stages, workflow_transitions, ticket_history | §7.4 | `ticket.stage_changed`, `ticket.hold_changed`, `ticket.closed`, `ticket.reopened` |
| `records` | inspections, estimates, approvals, repair_entries, test_results, handovers | `recordInspection`, `createEstimate`, `recordApproval(actor, {ticketId, estimateId, decision, decidedByName, decidedAt, then?: {toStageKey, reason?}})`, `recordRepair`, `recordTestResult(…, then?)`, `recordHandover` (calls `workflow.completeTicket`), `correctRecord(actor, table, id, input)`, `listRecords(actor, ticketId)` | `inspection.recorded`, `estimate.created`, `estimate.approved`, `estimate.rejected`, `repair.recorded`, `test.recorded`, `ticket.handed_over` |
| `notes` | notes | `addNote(actor, {ticketId, body, isInternal})`, `correctNote(actor, {noteId, body})`, `listNotes(actor, ticketId, {includeInternal})` | `note.added`, `note.corrected` |
| `photos` | ticket_photos | `requestUpload(actor, {ticketId, kind, contentType, sizeBytes})` → `{uploadUrl, path, token}`, `confirmUpload(actor, {path, …})`, `listPhotos(actor, ticketId)` → with signed view URLs, `removePhoto` (soft) | `photo.added` |
| `storage` | (bucket) | `interface StorageProvider { createSignedUpload(path, contentType); stat(path); getSignedViewUrl(path, ttlSec); remove(path) }`, `getStorage()` → `SupabaseStorageProvider` | — |
| `audit` | audit_log | `record(tx, actor, action, entityType, entityId, before?, after?)`, `listForEntity(actor, …)` | — |
| `events` | events | `emit(tx, actor, type, aggregateType, aggregateId, payload)`, `subscribe(type, handler)` (called from `services/events/subscribers.ts`), `dispatchPending()` | — |
| `notifications` | notification_log | `interface NotificationProvider { send(msg: OutboundMessage): Promise<SendResult> }`, `StubLogProvider`, `notify(actor, {channel, customerId, templateKey, vars})`. MVP: no automatic subscribers (Q26). | — |
| `qr` | (tickets.qr_* columns) | `getTagUrl(actor, ticketId)`, `regenerate(actor, ticketId)`, `revoke(actor, ticketId)`, `resolveToken(token)` *(system)* → `{ticketId, businessId} \| null`, `getPublicStatus(token)` *(system)* → `PublicTicketStatus \| null` | `qr.regenerated`, `qr.revoked` |
| `labels` | label_presets | `interface LabelRenderer { render(data: LabelData, preset: LabelPreset): React.ReactElement }`, `HtmlPrintLabelRenderer`, `getLabelData(actor, ticketId)`, `listPresets`, `upsertPreset`, `setServiceTypePreset` | `label_preset.updated` |
| `search` | (read-only) | `searchTickets(actor, TicketFilter)` → keyset page, `dashboardCounts(actor)` | — |
| `ratelimit` | rate_limit_buckets | `hit(key, {max, windowSec})` → throws `RateLimitError`, `ipKey(headers)` (HMAC of the IP) | — |

Other modules may import only another module's `index.ts`. If a module needs to react to something without the other module knowing about it, it subscribes to an event.

### 9.1 How to add a module
1. Create `src/server/services/<name>/` with `index.ts`, `README.md` (use `services/_template/README.md`), `<name>.service.ts`, `<name>.repo.ts`.
2. Add tables to `src/server/db/schema/<name>.ts` and follow §5.1. Run `pnpm db:generate`. Add a custom SQL migration (`pnpm db:custom <name>_rls`) with RLS, grants and triggers. Add the table to the tenancy test's expected list. The automated "every table has business_id + RLS" test will fail until you do.
3. Add Zod schemas to `src/shared/schemas/<name>.ts` and strings to `STRINGS.<name>`.
4. New permission keys: add them to `src/shared/permissions/keys.ts`, add a migration that inserts them into `permissions`, and add default grants to `tenancy/defaults/role-permissions.ts`. Existing businesses get them through a data migration (explicit SQL).
5. To react to core changes, register handlers in `services/events/subscribers.ts`. Do not edit other modules.
6. If it is behind a flag, add the flag to `FeatureFlagsSchema` with a default.
7. Write unit tests, integration tests (including one RLS cross-tenant case), and update `CLAUDE.md`.

---

## 10. UI, strings, settings, branding

### 10.1 Screens (mobile-first; max 2 taps to common actions)
| route | who (via can) | content |
|---|---|---|
| `/login` | public | email + password; rate-limited |
| `/account/password` | any staff | forced change on first login |
| `/dashboard` | dashboard.view | counts per stage, assigned to me, on hold, overdue (each card links to a filtered list) |
| `/tickets` | ticket.read | search box (number or phone), filters: stage, technician, date range, on hold, overdue; keyset pagination |
| `/tickets/new` | ticket.create | intake: phone lookup → existing customer (shows earlier tickets) or a new-customer fields block; service type; item; problem; priority; expected date; technician; photos |
| `/tickets/[id]` | ticket.read | header (number, stage badge, hold badge, priority, expected date, technician), **StagePanel** (the form for the current stage's record plus transition buttons from `getAvailableTransitions`), hold control, notes, photos, **Timeline**, QR/label actions |
| `/tickets/[id]/label` | label.print | print page (§11) |
| `/customers`, `/customers/[id]` | customer.read with scope `all` | search, detail, earlier tickets, edit |
| `/admin/users` | user.manage | list, create (temp password shown once), role, deactivate |
| `/admin/service-types` | service_type.manage | name, identifier label, label preset |
| `/admin/label-presets` | label_preset.manage | presets CRUD (mm sizes, fields) |
| `/admin/settings` | business.settings.manage | name, timezone, currency, default country, ticket prefix (only while no tickets exist), branding (logo upload LATER: URL field in MVP), contact |
| `/t/[token]` | public | staff redirect or customer status page |

StagePanel per stage: intake → edit item details; inspection → findings form; estimate → amount, currency (default business), notes; approval → shows the latest estimate plus a decision form (decision, decided by, when) and a "then" choice (repair / return / cancel); repair → repair notes; testing → pass/fail plus notes; handover → collected by, when, notes → completes the ticket. Each panel renders only if `can()` allows the record permission.

### 10.2 Strings
`src/shared/strings/en.ts` exports `STRINGS` as a nested `as const` object (`STRINGS.tickets.new.title`). Helper: `fmt(template, vars)`. No literal user-facing text in TSX. The lint rule `react/jsx-no-literals` excludes `src/components/ui/**` (shadcn-generated) and test files. Stage names and transition labels come from DB data, not STRINGS.

### 10.3 Settings, branding, flags (Zod in `src/shared/schemas/tenancy.ts`)
```ts
// Zod 4: use .prefault({}) for nested objects; .default({}) would skip the inner defaults.
// Source of truth: src/shared/schemas/tenancy.ts
BusinessSettingsSchema = z.object({
  photo: z.object({ maxUploadBytes: z.number().default(10_485_760), maxPerTicket: z.number().default(20),
                    maxLongEdgePx: z.number().default(1600), allowedTypes: z.array(z.string()).default(['image/jpeg','image/png','image/webp']) }).default({}),
  statusPage: z.object({ showExpectedDate: z.boolean().default(true), showItemSummary: z.boolean().default(true) }).default({}),
}).default({});
BrandingSchema = z.object({ displayName: z.string().optional(), logoUrl: z.string().url().optional(),
  colors: z.object({ primary: z.string().regex(/^#[0-9a-f]{6}$/i).default('#1d4ed8') }).default({}),
  contact: z.object({ phone: z.string().optional(), email: z.string().email().optional(), address: z.string().optional(), website: z.string().url().optional() }).default({}) }).default({});
FeatureFlagsSchema = z.object({ customerStatusPage: z.boolean().default(true), photoUpload: z.boolean().default(true) }).default({});
```
`getBranding(businessId)` is the **only** source for the business name, logo, colours and contact on every output (app header, status page, labels, LATER notifications). The primary colour is applied as the CSS variable `--brand-primary`. The business contact phone is business data, not customer personal data.

---

## 11. QR, labels, status page

- `qr.getTagUrl` builds the D16 token. Verification uses `crypto.timingSafeEqual`. The token parser rejects anything that is not exactly 39 chars of `[A-Za-z0-9_-]`, before any DB access.
- `/t/[token]` (server component, dynamic, `noindex`, `Referrer-Policy: no-referrer`):
  1. `ratelimit.hit('t:' + ipKey, {max: 30, windowSec: 60})`.
  2. `qr.resolveToken(token)` → null → "This tag is not valid" page (same response for unknown, revoked and malformed tokens).
  3. `tryGetActorContext()` (the non-redirecting variant; returns null when there is no session) → if a staff actor exists, is in the same business, and `can(ticket.read, ticket)` → `redirect('/tickets/' + id)`.
  4. Otherwise render `PublicTicketStatus`: `{ ticketNumber, itemSummary (type + brand + model, no identifier), stagePublicLabel, onHold, holdReasonPublic (STRINGS by enum), expectedDate (if setting), closed, resolutionPublic, business: getBranding() name/logo/contact }`. Nothing else: no notes, records, photos, customer data or prices.
  5. If the feature flag `customerStatusPage` is off, show the tag-valid page with business contact only.
- Labels: `/tickets/[id]/label?copies=1` renders through `HtmlPrintLabelRenderer` with the service type's preset:
  `@page { size: {width_mm}mm {height_mm}mm; margin: 0 }`, `.label { width: {w}mm; height: {h}mm }`, QR as inline SVG sized `{qr_size_mm}mm`, plus the listed `fields`. A print button calls `window.print()`. Admins edit presets in `/admin/label-presets` and choose the preset per service type in `/admin/service-types`.
- Default presets (data at provisioning; Q22):
  - "Small (laptops, devices)": 50 × 25 mm, QR 20 mm, fields `ticket_number, item_summary, received_date`
  - "Large (vehicles)": 100 × 60 mm, QR 40 mm, fields `ticket_number, item_identifier, item_summary, received_date, business_name, business_phone`

---

## 12. Non-functional

| area | rule |
|---|---|
| HTTPS | the host enforces it; `Strict-Transport-Security` header; Supabase cookies `secure` in production |
| Headers (next.config) | CSP (`default-src 'self'`; connect/img to the Supabase URL; no inline script other than Next's nonce mechanism if needed), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` (`no-referrer` on `/t/*`), `Permissions-Policy: camera=(self)` |
| Validation | Zod on every server action, route handler and service input; DB checks as the last line |
| Rate limits | `/t/*` 30/min/IP; login 10/min/IP and 5/min per email hash; `/api/v1/*` 120/min/user |
| Personal data | no phone or email in logs, events or audit (masked); `customers` not readable by technicians; the status page shows no customer data |
| Accessibility | semantic HTML, labelled inputs, visible focus, 44 px touch targets, colour contrast AA; `@axe-core/playwright` on login, ticket list, ticket detail, intake and status page with zero serious or critical violations |
| Performance | server components by default; client components only for forms and interactivity; no heavy client libraries; images compressed before upload; target Lighthouse mobile performance ≥ 80 on `/tickets` and `/t/[token]` |
| AI independence | nothing calls any AI service; `author_type 'ai'` exists only as data |
| Secrets | `.env.example` only; `src/server/env.ts` validates at startup; the Supabase secret key is used only in `services/users` (admin API), `services/storage`, and scripts |

Env vars (`.env.example`): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `DATABASE_URL` (pooled, transaction mode), `DIRECT_DATABASE_URL` (migrations), `APP_BASE_URL`, `QR_SECRETS` (`a:base64secret,b:…`), `QR_ACTIVE_KID`, `IP_HASH_SECRET`, `SEED_DEFAULT_PASSWORD` (dev only).

---

## 13. Testing strategy and acceptance mapping

| layer | tool | location | runs in |
|---|---|---|---|
| unit | Vitest | `src/**/*.test.ts` | `pnpm test` (no DB) |
| integration | Vitest (node, sequential) | `tests/integration/*.int.test.ts` | `pnpm test:int` (local Supabase must be running) |
| acceptance | Vitest | `tests/acceptance/*.int.test.ts` | `pnpm test:int` |
| architecture | Vitest (fs + regex) | `tests/architecture/*.test.ts` | `pnpm test` |
| e2e | Playwright (Chromium + mobile emulation Pixel 7) | `tests/e2e/*.spec.ts` | `pnpm test:e2e` (builds and starts the app against local Supabase plus the seed) |

Fixtures (`tests/fixtures`): `makeBusiness()` (calls `provisionBusiness` with a random slug, so tests never collide and need no truncation), `makeUser(business, roleKey)` (Supabase admin API plus membership; returns `{actor, accessToken}`), `makeCustomer`, `makeTicket(business, {stage?})` (moves through the engine with system-recorded records), `rawSql(sql)` (privileged, for asserting triggers).

Brief acceptance test → test files:
| # | acceptance test | file(s) | milestone |
|---|---|---|---|
| AT1 | One ticket passes all seven stages with full history; illegal jumps are refused | `tests/acceptance/at1-seven-stages.int.test.ts`, `tests/e2e/full-flow.spec.ts` | M4 (service), M6 (UI) |
| AT2 | Rejected estimate ends correctly; failed test returns to Repair | `tests/acceptance/at2-reject-and-fail.int.test.ts`, `tests/e2e/reject-and-fail.spec.ts` | M4, M6 |
| AT3 | Each role does only what is listed; technicians see only assigned | `tests/acceptance/at3-role-matrix.int.test.ts` (loops over §6.2 for every permission × role, via services **and** RLS), `tests/e2e/roles.spec.ts` | M2 (RLS), M4–M6 (services), M6 (e2e) |
| AT4 | Business A cannot access B via UI or API | `tests/acceptance/at4-tenancy.int.test.ts` (every table: select/insert/update via `withActor`; PostgREST with A's JWT refused (D23); grants; storage objects), `tests/e2e/tenancy.spec.ts` (B's ticket URL → 404; `/api/v1/tickets/{B id}` → 404) | M2, M7 |
| AT5 | QR opens the correct ticket; a revoked QR stops working; the status page never shows internal notes | `tests/acceptance/at5-qr.int.test.ts`, `tests/e2e/qr.spec.ts` | M8 |
| AT6 | Changing the label preset changes the printed size | `tests/e2e/label-preset.spec.ts` (asserts the `.label` box in mm and the `@page` size rule before and after the preset edit) | M8 |
| AT7 | Changing a workflow transition in the DB changes behaviour without code changes | `tests/acceptance/at7-data-driven-workflow.int.test.ts` (deactivate row 3 → estimate→approval refused; add a guard → enforced; add a role → allowed; insert a new transition → available) | M4 |

Architecture tests (`tests/architecture/rules.test.ts`):
- no writes to `stage_id|on_hold|hold_reason|hold_note|hold_since|resolution|closed_at` / `stageId|onHold|…` outside `src/server/services/workflow/`
- `src/server/db/client.ts` and `system.ts` imported only where D4 allows
- no `roleKeys` usage outside `services/workflow`, `services/users`, `services/permissions`, `server/auth`
- no `console.` outside `server/lib/logger.ts`
- every `src/server/services/*/` has `index.ts` and `README.md`
- every table in the Drizzle schema has `business_id` unless allow-listed (D6)

---

## 14. LATER features: designs only, do not build

| feature | what is already in place | design |
|---|---|---|
| **Offline write sync** | `idempotencyKey` on transitions; `version` on tickets; append-only notes and records; the PWA shell | **Outbox:** the client keeps an IndexedDB `outbox` store `{id (uuid = idempotencyKey), command ('ticket.transition' \| 'note.add' \| 'record.*' \| 'ticket.update'), payload, baseVersion, createdAt, attempts, status}`. A sync worker in the SW or the app replays FIFO per ticket to `POST /api/v1/commands`, which dispatches to the same services. The server stores processed keys in a `command_log(business_id, idempotency_key unique, result jsonb)` table. **Conflicts:** append-only commands (notes, records) never conflict; transitions carry `expectedFromStageKey`, and a mismatch returns 409 with the current state, which the UI shows as "moved by someone else; review"; field updates carry `baseVersion` and a mismatch returns a per-field diff for the user to choose; photos are queued as blobs and uploaded after their parent command succeeds. Read cache: per-ticket snapshots, encrypted at rest (WebCrypto key derived per session) because of personal data. |
| Push notifications | events + subscribers; notifications interface | `push_subscriptions` table; a `WebPushProvider` implementing `NotificationProvider`; a subscriber on `ticket.stage_changed` |
| SMS / WhatsApp | `NotificationProvider`, `notification_log`, customer `preferred_language` | providers per channel; templates per language; a consent flag per channel |
| Customer login | `actor_type`, scopes, status DTO | `customer_accounts(business_id, customer_id, user_id)`; a `customer` role with new scope `own`; RLS `customer_id = app.current_customer_id()` |
| Full per-company theming | `branding` JSONB, `getBranding()`, CSS variable | extend `BrandingSchema` (palette, fonts); map to CSS variables in the root layout |
| Label designer and printers | `LabelRenderer` interface, `label_presets.fields` | add a `layout jsonb` column; `ZplLabelRenderer` / `EscPosLabelRenderer`; a print agent |
| Voice agent and agent API | `ActorContext.kind = 'agent'`, services take an actor, `author_type 'ai'`, `preferred_language`, `recording_consent`, `/api/v1` pattern | `agent_api_keys(business_id, name, key_hash, role_id, last_used_at, revoked_at)`; `Authorization: Bearer` → actor with that role's permissions; `calls(business_id, customer_id, ticket_id, direction, started_at, ended_at, recording_path, consent_snapshot, transcript, summary)`; AI notes = `notes.author_type='ai'`, always internal until staff publish them; verification rules: the caller's phone must equal the customer's E.164 **and** the caller must state the ticket number before any status is disclosed |
| Custom stages and fields UI | `workflow_*` data per service type; `custom_field_definitions`; `tickets.custom_fields` | **Fields and step renaming built in M11.** Still LATER: adding, removing and reordering steps, and a form builder per step |
| Reports | events, history, audit | read models built from `ticket_history` |
| Billing | estimates in minor units | `invoices`, `payments` subscribed to `ticket.handed_over` |

---

## 15. Milestones

**Definition of Done for every milestone:**
1. `pnpm lint && pnpm typecheck && pnpm test` pass.
2. `pnpm db:reset && pnpm test:int` pass (local Supabase running).
3. `pnpm test:e2e` passes for the specs that exist.
4. Every new module has `README.md`. `CLAUDE.md` "Current status" is updated. Open questions found during the milestone are added to §16.
5. Commit on the branch `main` (or a feature branch, if the user asks) with message `feat(mN): <summary>` plus the attribution trailer. Do not push unless asked.
6. Give the user a summary (what was built, test results, deviations, new questions), then **stop and wait for "next".**

### M1: Setup, CI, auth, roles/permissions tables
Build:
- `git init`; `.gitattributes`, `.gitignore`, `.editorconfig`, `.nvmrc` (current Node LTS), `.prettierrc`.
- `pnpm create next-app` (TS, App Router, Tailwind, ESLint, `src/`, alias `@/*`). Set `tsconfig` to `strict`, `noUncheckedIndexedAccess`.
- shadcn init plus base components (button, input, label, form, card, badge, select, dialog, sheet, table, sonner, dropdown-menu, textarea, tabs, skeleton).
- Vitest (two configs), Playwright, `@axe-core/playwright`, `tsx`, `supabase` CLI devDependency, `supabase init` (config only), drizzle-orm, drizzle-kit, postgres, zod, `@supabase/ssr`, `@supabase/supabase-js`.
- `src/server/env.ts`, `src/server/lib/{errors,logger,redact,ids,action-result}.ts`, `src/shared/strings/en.ts`, ESLint rules (`react/jsx-no-literals` in app/components, `no-restricted-imports` per §4).
- Schema plus migrations: enums used so far, `businesses`, `business_counters`, `memberships`, `permissions`, `roles`, `member_roles`, `role_permissions`. Custom SQL: `app` schema, `current_business_id`, `perm_scope`, `touch_updated_at`, RLS and grants for these tables, the permission catalog insert.
- `server/db/{client,with-actor,system}.ts`; `shared/permissions/{keys,can}.ts`; `services/permissions`; a minimal `services/tenancy` (`provisionBusiness` with roles and role_permissions only for now; defaults in `tenancy/defaults/`).
- Auth: `@supabase/ssr` server/browser clients, session refresh in middleware/proxy, `/login` (server action), logout, `(staff)/layout.tsx` gate, `/account/password` forced change, placeholder `/dashboard` showing the user name and role names via STRINGS.
- `scripts/{migrate,db-reset,provision-business,create-user,seed}.ts` (seed: demo business plus one user per role, password from `SEED_DEFAULT_PASSWORD`).
- package.json scripts (§ CLAUDE.md commands). `.github/workflows/ci.yml`: job `checks` (install, lint, typecheck, unit) and job `integration` (supabase start, db:reset, seed, test:int, e2e with Playwright Chromium).
Tests: `can.test.ts` (scope logic), `redact.test.ts`, `env.test.ts`; `tests/integration/permissions.int.test.ts` (changing a `role_permissions` row changes `loadPermissionMap` and `can`); `tests/integration/rls-foundation.int.test.ts` (user in A cannot read B's `roles`/`memberships` via `withActor`; PostgREST does not expose the tables; BYPASSRLS check); `tests/architecture/rules.test.ts` (initial rules); `tests/e2e/auth.spec.ts` (unauthenticated → /login; admin logs in → dashboard; wrong password → error).
Acceptance checks: all of the above green; `pnpm dev` works on Windows; CI file is valid YAML (`actionlint` optional).
**BYPASSRLS check (must be done in M1):** run `select rolname, rolbypassrls from pg_roles where rolname = current_user` on both `DATABASE_URL` and `DIRECT_DATABASE_URL` (local; repeat against the cloud project in M9). If `rolbypassrls` is false, FORCE RLS would make `withSystem`, provisioning, seed and migrations see zero rows. In that case `withSystem` must `set local role service_role` (which has BYPASSRLS in Supabase), or FORCE is dropped. Record the result and the choice in CLAUDE.md "Current status" and as a test in `rls-foundation.int.test.ts`.
**Data API check:** `supabase/config.jsonc` `api.schemas` excludes `public` (D23). Test: a PostgREST request with a valid user JWT to `/rest/v1/roles` fails.

### M2: Schema, migrations, RLS, seed data, multi-tenant tests
Build:
- All remaining tables (§5.3) and enums, all SQL functions (§5.4), triggers (updated_at, append-only, engine-columns guard, service_type immutability), all RLS policies and grants (§5.5), the storage bucket `ticket-photos` (private) with storage policies, `rate_limit_buckets` with `app.rate_limit_hit`.
- `tenancy/defaults/`: roles, role-permissions (§6.2), service types (Laptop & electronics repair → Small preset; Car service → Large preset), stages (§7.1), transitions (§7.2, merged to 16 rows), label presets (§11). `provisionBusiness` creates all of them in one transaction.
- `scripts/check-workflow.ts`.
- The seed creates two businesses ("Demo Repair Co", "Other Service Co") with users per role. Sample customers and tickets are added in M3 and M4, when their services exist.
Tests: `tests/acceptance/at4-tenancy.int.test.ts`: enumerate public tables from `information_schema`; assert each has RLS enabled and forced and a `business_id` column (except the allow-list); assert `anon` has no privileges and `authenticated` has no DELETE on any table (`information_schema.role_table_grants`); for every tenant table, insert a row in B (system), then as A's admin through `withActor`: select → 0 rows, update → 0 rows, insert with B's business_id → rejected; PostgREST with A's JWT on every table → error (D23: not exposed); storage: A cannot list or download B's path. `tests/integration/triggers.int.test.ts`: append-only tables reject UPDATE/DELETE even for the privileged role; a direct `update tickets set stage_id` without the engine flag is rejected; insert with a non-initial stage is rejected. `tests/integration/provisioning.int.test.ts`: counts of defaults; `check-workflow` passes. `tests/acceptance/at3-role-matrix.int.test.ts` (RLS part): technician select on tickets returns only assigned rows; technician selects only the customers of assigned tickets.
Acceptance checks: `pnpm db:reset && pnpm db:seed` runs cleanly twice in a row (reset in between); all tests green.

### M3: Customers, tickets, intake form with photos, audit log
Build: `services/{customers,tickets,notes,photos,storage,audit,events(emit only),users}`; `shared/domain/{phone,ticket-number,money,dates}.ts`; ticket numbering via `app.next_ticket_seq`; `tickets.createTicket` uses `workflow.initialStageId` and `workflow.recordCreated` (only these two workflow functions are built now, in `services/workflow`); screens: `/customers`, `/customers/[id]`, `/tickets/new` (intake with phone lookup and earlier tickets), `/tickets/[id]` (header, details, notes with internal flag and correction, photos, simple timeline), `/tickets` (plain list; search comes in M7), `/admin/users`. Client image compression in `src/lib/compress-image.ts`; `PhotoUploader` component. Seed: 5 customers and tickets at intake.
Tests: unit: phone normalisation (local and international inputs → E.164 with the business country; invalid rejected), ticket number format, Zod schemas. Integration: create customer (duplicate phone rejected), findByPhone, create ticket (number increments per business; two businesses both get `-000001`; concurrent creates make no duplicates: 20 parallel), audit rows written with a masked phone, `ticket.created` event row, notes append-only plus correction keeps the original, photo requestUpload rejects bad type and size, confirmUpload verifies the object, technician cannot create a ticket or customer. e2e: `intake.spec.ts` (reception creates a customer plus a ticket with a photo on mobile viewport → detail page shows the number and photo).
Acceptance checks: all green; logs from a full intake run contain no phone number (test captures logger output).

### M4: Workflow engine: stages, transitions, history, on-hold flag, events
Build: the full `services/workflow` (§7.3–7.5), guard registry, `getAvailableTransitions`, hold/release, `completeTicket`, reopen; `services/events` dispatcher plus `subscribers.ts`; `services/notifications` (interface, `StubLogProvider`, `notification_log`); `tickets.assignTechnician`; UI: a generic `StagePanel` showing transition buttons (from `getAvailableTransitions`, with blocked reasons), a reason dialog, a hold control, assignment control, and the full timeline (history plus notes plus records). Tests use fixture helpers to create stage records (record services and screens arrive in M5/M6).
Tests: AT1 service-level (full happy path, history has 7 stage entries in order plus created plus closed; illegal jumps: intake→repair, estimate→approval without estimate, approval→repair with rejected approval → each refused with the right code). AT2 service-level. AT7. Integration: stale `expectedFromStageKey` → 409; idempotency key replay returns the same result with no double history; hold blocked in a stage without `allows_hold`; transition while on hold refused except cancel; technician cannot transition an unassigned ticket; role not in `allowed_role_keys` refused even with permission; every transition emits `ticket.stage_changed` and the dispatcher marks it dispatched; a failing subscriber leaves `dispatched_at` null and records `last_error`. Architecture: the stage-write rule is now active.
Acceptance checks: AT1 (service), AT2 (service), AT7 green.

### M5: Inspection, estimate, approval screens
Build: `services/records` (inspection, estimate, approval, correction), StagePanel forms for inspection, estimate and approval (decision plus "then" action composing `recordApproval` + `transition` in one transaction), money input/format with the business currency, events `estimate.created/approved/rejected`.
Tests: integration: the approval must reference the latest estimate; reception can record approval but not estimate (per default matrix); the technician can only record on assigned tickets; recordApproval with `then` rolls back both if the transition fails. e2e: `estimate-approval.spec.ts`.
Acceptance checks: green; AT3 role cases for these permissions added.

### M6: Repair, testing, handover screens
Build: repair, testing and handover forms; `recordHandover` → `completeTicket`; the closed-ticket view (read-only panels, reopen button for those allowed); the "returned without repair" handover path.
Tests: e2e `full-flow.spec.ts` (AT1 through the UI using separate role logins: reception intake → manager assigns → technician inspects → technician estimates → reception records approval → technician repairs, tests fail, repairs again, tests pass → reception hands over → timeline shows everything); `reject-and-fail.spec.ts` (AT2 via UI); `roles.spec.ts` (AT3: technician list shows only assigned; direct URL to an unassigned ticket → 404; reception sees no inspection form; manager sees no admin menu). Complete `at3-role-matrix.int.test.ts` across every permission.
Acceptance checks: AT1, AT2, AT3 fully green.

### M7: Dashboard, search, filter
Build: `services/search` (`searchTickets` with filters: number (accepts `QZ-000123`, `000123`, `123`), phone (normalised E.164 exact, or a last-digits suffix ≥ 4 digits), stage, technician, created date range (business time zone), on hold, overdue; keyset pagination 25), `dashboardCounts` (open tickets per stage, assigned to me, on hold, overdue = `expected_date < today(business tz) and closed_at is null`); `/tickets` filters (URL search params), `/dashboard`; `/api/v1/tickets` and `/api/v1/tickets/[id]` (session-auth, same services, rate-limited).
Tests: integration for each filter and their combinations, scope (a technician's counts are only assigned), time zone edge (a ticket created at 23:30 local falls on the correct date). e2e: `search.spec.ts`; `tenancy.spec.ts` (AT4 UI and API parts).
Acceptance checks: AT4 fully green.

### M8: QR token, label presets, print page, customer status page
Build: `services/qr` (token, resolve, regenerate, revoke, public DTO), `services/labels` (`LabelRenderer`, `HtmlPrintLabelRenderer`, presets CRUD, service type preset selection), `services/ratelimit`, `/t/[token]`, `/tickets/[id]/label`, `/admin/label-presets`, `/admin/service-types`, branding applied to the status page and labels.
Tests: unit: token encode/decode, tampering (flip one char → invalid), wrong kid, length checks, rotation (old kid still valid while listed). AT5 integration: resolve → the correct ticket; revoke → null; regenerate → the old token null, the new one valid; `getPublicStatus` output keys match the whitelist exactly; render the page HTML with an internal note containing a unique marker → the marker is absent. e2e `qr.spec.ts`: staff logged in opens `/t/{token}` → lands on the ticket; logged out → status page; revoked → invalid page; rate limit → 429 page after the limit (with a low limit in the test env). AT6 `label-preset.spec.ts`.
Acceptance checks: AT5, AT6 green.

### M9: Installable PWA shell, hardening, README, deployment guide
Build: `app/manifest.ts` (name from STRINGS, theme colour, icons 192/512/maskable), `public/sw.js` (precache static assets plus `/offline.html`; network-first for navigations falling back to offline; never cache `/api`, `/t/`, or HTML responses that carry data), SW registration in a small client component (production only); security headers (§12); rate limit on login; `/admin/settings` (business settings and branding); axe checks; Lighthouse pass; `README.md` (what it is, local setup on Windows/macOS, commands, architecture overview linking PLAN.md); `docs/DEPLOYMENT.md` (create a Supabase project, remove `public` from the Data API exposed schemas (D23), run the BYPASSRLS check, run migrations against it, set env vars, create the first business via `pnpm provision:business`, deploy to the host, set `APP_BASE_URL`, generate `QR_SECRETS`, backups, the free-tier pausing note, secret rotation procedure).
Tests: e2e `pwa.spec.ts` (manifest served and valid; SW registers in a production build; offline navigation shows the offline page); `a11y.spec.ts`; `headers.spec.ts`. A full run of every acceptance test.
Acceptance checks: everything green; app installable in Chrome (manual check listed in the summary).

### M10: Staff app redesign and branding (asked for by the user after M9)
Build: sidebar on computers and tab bar on phones; the business's name, logo and colour in the staff app (§10.3); the missing §10.1 settings; Home with a work list; the ticket list as a table when there is room; a redrawn ticket page with one-tap assignment; a shorter new-ticket form. No new data tables. Done when the earlier browser tests pass (updated only where the screen deliberately changed) and new ones cover the brand colour and the Home list.

### M11: Generic and customisable businesses (asked for by the user after M10)
Design: `docs/superpowers/specs/2026-12-09-generic-business-design.md`; plan: `docs/superpowers/plans/2026-12-09-m11-generic-business.md`. Build: industry templates (electronics, vehicles, appliances, other) copied at provisioning; add and switch off service types; custom intake fields (`services/fields`, one new column `custom_field_definitions.is_public`); a business's own words for item, technician, repair and ticket; rename steps and their labels. No new tables, no new permission keys. Done when the earlier tests pass and new ones cover each of these.

### M14 to M24: Commercial platform (approved by the user 2026-12-09)
Design (binding, and it overrides the §2 decisions and §16 answers it lists in its §3): `docs/superpowers/specs/2026-12-09-commercial-platform-design.md`. Its §15 assumptions are Q61 to Q71. One plan per milestone in `docs/superpowers/plans/` is written just before that milestone is built. **Process change (user, 2026-12-09):** milestones run back to back without waiting for "next"; each milestone runs typecheck, lint, `pnpm test` and its own new integration tests; the full suite (int + e2e) runs in M24 (the numbers moved up by one when M19 business types was added on 2026-12-10). After each milestone, tell the user whether to clear the chat and start a new one.

**M24 (hand-over):** full `pnpm check` and every browser spec run and fixed; `README.md` has a feature map; `docs/DEMO-SCRIPT.md` is the 5-minute walkthrough; `docs/DEFERRED.md` lists what is left out on purpose, known gaps and what has not been verified by hand. Plan: `docs/superpowers/plans/2026-12-10-m24-harden-handover.md`.

---

## 16. Open questions (each has a default that is used unless the user says otherwise)

| # | question | default used |
|---|---|---|
| Q1 | Who creates new businesses (tenants)? | **Reopened and answered (M13):** the product owner, in the app at `/platform`, as the platform owner. It is a login flagged `app_metadata.platform_admin` with no membership, so it has no business actor and cannot read tickets. `pnpm provision:business` still works. Deviation from the earlier plan: a flag on the login, not a `platform_admins` table (no new global table, no D6 change). |
| Q2 | Can one staff user belong to more than one business? | **Answered:** no, staff belong to one business. The `memberships` schema needs no change; the app uses the single active membership. |
| Q3 | Hosting and cost? | **Answered:** free tiers only; build and run locally for now. Commercial release requirements (paid plans, hosting terms) are handled later by the team lead. See R2, R3. |
| Q4 | Default country, time zone, currency? | **Answered:** UAE (`AE`, `Asia/Dubai`, `AED`) by default; other GCC countries or India are chosen per business. The second seed business uses `IN` / `Asia/Kolkata` / `INR`. |
| Q5 | Ticket number format? | Per-business prefix (default `QZ`), `-`, 6-digit zero-padded sequence that never resets and grows past 6 digits. Prefix editable only before the first ticket. |
| Q6 | Photo limits? | JPEG/PNG/WebP; ≤ 10 MB before compression; compressed client-side to ≤ 1600 px on the long edge (about ≤ 1 MB); max 20 per ticket. HEIC is not accepted (iOS converts to JPEG in file pickers). |
| Q7 | "Reopen" semantics? | **Answered (as recommended):** Admin/Manager only, reason required. Closed Handover → Inspection; Cancelled → Intake. Clears `closed_at` and `resolution`. |
| Q8 | Can a ticket change stage while on hold? | No, except cancellation. Release the hold first. |
| Q9 | Can estimates be revised? | Yes. A new estimate row; the latest is current; an approval references the specific estimate it approves. |
| Q10 | Who creates the estimate? | **Answered:** the consulting (assigned) technician usually does; Admin and Manager can too. Reception presents it and records the decision. |
| Q11 | Can a Manager do intake and edit tickets? (Brief: "all tickets".) | Yes: manager has ticket.create/update and all stage-record permissions, but no user/settings management. |
| Q12 | What customer data can a Technician see? | **Answered:** contact details (name, phone, email) of customers on their assigned tickets, so they can ask whether to proceed. No customer list or search. Businesses differ: each business has its own `role_permissions` rows, so the grant can be removed per business. |
| Q13 | What does the customer status page show? | **Answered (confirmed):** ticket number, item summary (type, brand, model; no serial or plate), customer-facing stage label, on-hold with a generic reason, expected date, collected/returned/cancelled state, business name/logo/contact. No prices, notes or photos. |
| Q14 | Can two customers share one phone number in a business? | No: phone is unique per business; intake finds the existing customer. |
| Q15 | Must a technician be assigned before Inspection starts? | Yes (guard `technician_assigned` on Intake → Inspection). Removable as data. |
| Q16 | What does the handover record require? | Collected-by name, date/time (default now), optional notes. No signature or ID capture. |
| Q17 | "Overdue" definition? | `expected_date` before today in the business time zone and the ticket not closed. |
| Q18 | Priority values? | low / normal / high / urgent, default normal. Display only (no SLA logic). |
| Q19 | Is the expected date a date or a date-time? | Date only. |
| Q20 | Staff account creation? | Admin creates with email + temporary password shown once; forced change at first login. No email invites in MVP. |
| Q21 | Does a cancelled ticket need a handover record (item returned)? | No. Cancel closes immediately; a note can record the return. |
| Q22 | Label preset sizes and fields? | Small 50×25 mm, QR 20 mm; Large 100×60 mm, QR 40 mm (fields in §11). No customer name on labels by default (personal data on the item). |
| Q23 | Data deletion/retention? | Soft delete only, no hard delete in the UI. A retention policy is LATER. |
| Q24 | Product name spelling: "QUE ZONE" (brief) vs folder `cue-zone`? | "QUE ZONE" in UI and docs; the repo folder stays as is. |
| Q25 | Git hosting for CI? | GitHub Actions workflow included. It runs once you push to a GitHub repo (no push without your say-so). |
| Q26 | Any automatic customer notifications in MVP (for example "ready for collection")? | None. The stub provider and interface exist; no subscriber sends anything. |
| Q27 | Can a ticket's service type change after intake? | No (immutable). Cancel and create a new ticket. |
| Q29 | Is the Supabase Data API used for app tables (D23)? | Default stands: not exposed (a free config setting). The user's reply was about paid plans: local and free for now. |
| Q28 | A ticket in Handover that has not been collected yet: can it go back (e.g. the customer finds a fault at pickup)? | No outgoing transition until the handover is recorded; then a manager reopens it (Handover → Inspection). Add a `handover → repair` row as data if you want a shortcut. |
| Q30 | Reception cannot assign (`ticket.assign`). Should the intake form still offer a technician? | No: the picker appears only for people who may assign (admin, manager). Others create the ticket unassigned. |
| Q31 | Who may correct a note? | Only its author. A note can be corrected once; further changes correct the newest version. |
| Q32 | May an admin deactivate or demote themselves? | No, so a business cannot lock itself out. Reactivating a user has no screen yet. |
| Q33 | Who can be assigned a ticket? | Members whose role has `repair.record` on assigned tickets (the Technician role by default). Managers and admins are not offered. |
| Q34 | Should a ticket show steps the person cannot take? | Steps their role can never take are hidden. Steps that are only blocked for now are shown greyed, with what is missing. |
| Q35 | How often is a failed event retried? | Up to 10 times, each time a later change triggers delivery. No scheduled retry (no subscribers exist yet). |
| Q36 | When may a stage record be added or changed? | Only on an open ticket that is at that record's step (estimate: the Estimate or Approval step). So a decision cannot be changed once the ticket has moved on to repair. |
| Q37 | Who may correct a stage record? | Anyone who may record that type on the ticket (so a manager can fix a technician's estimate). Only the current record can be changed; earlier versions stay visible. |
| Q38 | After a reopen, do the earlier inspection, estimate and approval still count? | Yes, as the guards in §7.3 are written. Changing the estimate makes the old approval stop counting, so the customer is asked again. |
| Q39 | Are repair entries and test results one record or several? | Several: each is its own record, and each visit to Repair or Testing starts fresh. Records from an earlier visit cannot be changed. |
| Q40 | What if a business renames a stage or adds its own? | The record forms are tied to the six default stage keys (§10.1). **M11:** an admin can rename a step, what the customer reads and the buttons (`/admin/steps`); keys, order and rules never change. Adding a step is still not built; a new one would get move buttons but no record form. |
| Q41 | The search box takes a number or a phone: what do plain digits mean? | Both: the ticket with that number and, from four digits, phones ending in them. |
| Q42 | Do the dashboard cards include closed tickets? | No. They count open tickets, and their links add an "Only open tickets" filter so the list matches the count. |
| Q43 | A phone search puts the number in the page address (§15 asks for URL search params). Is that acceptable for logs? | Accepted for the MVP. The dev server does not print searches; a hosting provider's access logs will contain them. Review before going live (M9). |
| Q44 | Where is the status page limit applied, and whose address is counted? A page cannot answer 429. | In `src/proxy.ts`, before the page runs. The address is the first `x-forwarded-for` entry, so the host must set or replace that header; otherwise visitors can avoid the limits, or all share one (DEPLOYMENT.md §5). |
| Q45 | Can a switched-off tag be replaced? | Yes. "Make a new tag" switches the ticket's tag back on with a new code. Old codes stay dead. |
| Q46 | Who may see a ticket's tag address? | Anyone with `label.print` or `qr.manage` for the ticket. |
| Q47 | Can admins add or remove service types and label sizes? | **M11 (replaces the MVP answer):** admins can add a service type (it gets the default steps, and optionally a template type's custom fields) and switch one off or on; never delete. The last active type cannot be switched off. Label sizes: add and edit, no deleting. |
| Q48 | What can an admin change on the settings screen? | Everything §10.1 lists (business name, time zone, currency, country, ticket prefix until the first ticket exists) plus branding, contact details, what the status page shows and the photo limits. |
| Q49 | How strict is the content security policy? | Scripts need a per-request nonce. Inline styles are allowed (label sizes and brand colour use them). Images may come from any https host, for business logos. |
| Q50 | Lighthouse (§12, target ≥ 80 mobile) | **Not run yet.** A manual check in DEPLOYMENT.md §6. |
| Q51 | What is the health check (R3)? | `GET /api/health`: answers ok when the app can reach the database; limited per address. |
| Q52 | Can any brand colour be used? | Only one dark enough for white text (4.5:1). A paler one is refused; an old stored pale colour falls back to the default blue. |
| Q53 | Which service type is preselected on a new ticket? | The only one, when there is one. With several, none: staff must choose. |
| Q54 | How far does white-labelling go? | The staff app, labels and status page carry the business name, logo and colour. Own web address, own app icon and branded sign-in are listed on the settings screen as "Not available yet" and are not built. |
| Q55 | What does Home show under "Needs doing now"? | Open tickets that are overdue, then on hold, then assigned to you, at most 5 of each, each ticket once. |
| Q56 | Do templates change a business that already exists? | No. A template is code copied once at provisioning (D7). Without `--template`, a business gets today's two service types, no fields and the default words. |
| Q57 | Can custom field values be changed after intake? | Not in M11 (the same gap as item details). Values are never written to audit, events or logs, only the field keys. |
| Q58 | How does a new business's admin get their login? | The platform screen shows a temporary password once; the platform owner passes it on. The admin must change it at first sign-in. An email invite waits for the email milestone. |
| Q59 | What can the platform owner do? | Create a business and its first admin, and list businesses with their admin and staff count. No suspending, deleting, password reset or ticket access. The owner has no password-change page yet. |
| Q60 | Which business is the sales demo? | `laptops` (Gulf Laptop Care), seeded by `pnpm db:seed` with 5 logins and 32 tickets made through the real services. `demo` is untouched because the browser tests use it. |
| Q58 | Which words can a business change, and where do the new words show? | Item, technician, repair and ticket, each singular and plural, English only. They appear on every staff screen, error messages in the app and the customer status page. The `/api/v1` answers and the page title of the status page use the default words. |
| Q59 | Do custom fields appear on labels, in search or on the dashboard? | No. The ticket page shows them; the status page shows only fields marked public. |
| Q60 | Can a field's type or key, or a service type's key, change? | No. Archive instead of delete. A field switched off still shows on tickets that have a value for it. |
| Q72 | Is the problem per item or per ticket? (M15) | Per item. The first item's problem is required, later items' problem is optional; `tickets.problem_description` mirrors the first item that has one. |
| Q73 | How many items and accessories? (M15) | At most 10 items per ticket; at most 20 accessories per item, 60 characters each. The electronics template no longer has an "Accessories received" custom field, because every item now has accessories. |
| Q74 | Who may remove a photo? (M15) | Staff with `ticket.update` (admin, manager, reception). Technicians may add photos but not remove them. Removal hides the photo (soft delete); the file stays for the audit trail. |
| Q75 | Until when can custom field values change? (M15, answers Q57) | The same window as items: while the ticket is open and before the Repair step. Audit records the changed keys only. |
| Q76 | How is the intake signature stored? (M15) | A PNG as photo kind `signature` in the private bucket. It does not count toward the photo limit, is shown apart from the photos, a new one replaces the old one, and it follows the photo upload switch. |
| Q77 | What happens to `/t/{token}` once the QR holds the staff address `/s/{token}`? (M16) | Until M18 the same token still opens the customer status page at `/t/`, so labels printed before M16 keep working. M18 gives customers their own tracking token. |
| Q78 | Which font does the label PDF use? (M16) | The built-in Helvetica. Letters it cannot draw (Arabic, Hindi) print as `?`; the browser quick print draws them. Embedding a font is deferred. |
| Q79 | What happens when someone signed out scans a sticker? (M16) | Sign-in, then straight on to the ticket (`/login?next=`, accepted only for paths on this site). |
| Q80 | What does staff see for a sticker they may not open? (M16) | The same "This tag does not open here" page for another business's sticker, a technician's unassigned ticket, and a switched-off or made-up tag. |
| Q81 | What is the default label? (M16) | The one new service types start with. At most one per business (unique index); making another the default moves it. |
| Q82 | How is the business name shown on a label, and when does the USB scanner listener act? (M16) | The `business_name` field (no separate switch); the field list stays in the `fields` column. The listener acts only when the focus is not in a text field, and not on `/scan`, which has its own input. |
| Q83 | Which permission ticks a handover item? (M17) | The existing `handover.record` (admin, manager, reception), not a new `handover.check` key. |
| Q84 | How is a handover tick stored and read? (M17) | Append-only `handover_item_checks`; unticking is a new row with `checked = false`. An item is ticked when its newest row since the ticket entered Handover says so. Close guard `all_items_checked`. |
| Q85 | Estimate lines, VAT and the old single price (M17) | `estimate_lines` per estimate version; the server works out totals; the rate is `settings.tax.rateBp` (default 500) copied onto the estimate. The single `amount` input still works with no lines and no VAT. |
| Q86 | What does dropping a board card do? (M17) | It calls the normal `transition`; if the engine refuses, the ticket opens so the next-step box can ask for what is missing. A "Move to" select on each card replaces drag on touch and keyboard. The board shows up to 100 newest open tickets. |
| Q87 | How does a customer approve without an account? (M18) | `tracking.decide` runs as actor kind `customer` (role key `customer`, permissions `ticket.read`, `ticket.transition`, `approval.record` only) in one privileged transaction (`withCustomerScope`, used only by `services/tracking`) that `withActor` joins, so `records.recordApproval` and the engine run unchanged. The two Approval moves allow role `customer` (migration 0015 and defaults). `approvals.channel` records `tracking_link`. |
| Q88 | Can the staff sticker still open the customer page? (M18) | No. `/t/{token}` accepts only the tracking token (HMAC over a `track:` prefix, own `tracking_version`); the sticker token opens only `/s/`. Staff opening a tracking link see the customer view. |
| Q89 | Which emails, to whom? (M18) | Four, each switchable in admin settings (`settings.notifications`, all on): received, step changed (not closing steps), estimate ready (enters `approval`), ready to collect (enters `handover`). Only to a customer with an email. Plus staff "Email the link". |
| Q90 | What if an email fails? (M18) | Logged in `notification_log` as `failed` and in the server log; no retry. `notification_log.event_id` stops a re-delivered event sending twice. Without `SMTP_HOST` messages are only logged. |
| Q91 | Password reset and invites (M18) | "Forgot your password?" uses Supabase Auth's own reset email (local: Mailpit) and lands on `/auth/confirm` then `/account/password`. Same answer whether or not the address has an account. Invites stay as today (temporary password shown once); staff can send themselves a reset link. |
| Q92 | Does editing a business type change companies that already use it? (M19) | No. It applies to new companies; existing ones keep their copy. |
| Q93 | How do existing companies get a new type field? (M19) | The platform owner presses "Copy new fields to existing companies"; only missing keys are added, nothing is changed or removed. |
| Q94 | Can a company delete a field that came from its type? (M19) | No, only switch it off (there is no delete for any field), so reports across one type stay comparable. |
| Q95 | Logo inside the QR (M19) | Optional, off by default. Error correction H, logo square at most 20% of the code width; the worst case (square blank) is decoded with jsQR before the design is saved. QR colour must be dark (4.5:1 on white). |
| Q96 | Where are platform changes audited? (M19) | Global table `platform_audit_log` (no grants to app roles), written by the platform service through `withSystem`. `audit_log` needs a business. |
| Q97 | "Common sizes" at print time (M19) | A fixed list in code (40×30, 50×25, 50×50, 62×29, 100×50, 100×75 mm) plus a custom size, applied to the chosen design. A different shape moves the QR (side on wide, top on square). |
| Q98 | Which service type does a business type give? (M19) | One, named by the type's `service_key`/`service_name` (columns added to the spec's list). |
| Q99 | Where do type fields go? (M19) | Copied with `service_type_id = null` (every service type) and `from_business_type = true`. |
| Q100 | Provisioning without a type (M19) | Keeps the product's two service types (tests rely on it). The `demo` seed business now has a type, so one service type and no choice at intake. |
| Q101 | Company without a subscription (M20) | No plan limits and counts as active (scripts, tests, older companies). The platform owner can start one; new companies from `/platform/new` always get one. |
| Q102 | Who writes billing rows (M20) | Staff can only read their own business's billing rows. All writes go through `services/billing` with `withSystem`, after a `billing.topup` or platform check. |
| Q103 | Monthly revenue (M20) | Sum of band prices of `active` and `past_due` subscriptions. Trials are not revenue. |
| Q104 | Run billing and overdue (M20) | The platform owner runs billing per company: band price plus voice usage since the last invoice, due in 7 days, period moves on a month. Overdue and `past_due` are worked out when read; no scheduler. |
| Q105 | Inactive company (M20) | No new ticket for 14 days. |
| Q106 | Platform audit (M20) | Platform actions on a company go to its `audit_log` with actor type `platform`; plan edits go to `platform_audit_log`. |
| Q107 | Wallet maths (M20) | Balance and ledger change in one transaction under a row lock. Voice is blocked when prepaid with auto-block and balance at or below 0, or in usage mode with the cap reached. |
| Q108 | Time zone of platform screens (M20) | Asia/Dubai. A suspended company's staff see only a "suspended" page; customer tracking pages stay open. |
| Q109 | Is the voice agent a database role (M21)? | No (changes spec §7): `agentActor` carries only `agent.lookup` and `agent.note`, has no membership, never counts as staff and never shows in role lists. The admin role does not get the `agent.*` keys. |
| Q110 | How does the agent API reach the database (M21)? | `services/voice` uses `withSystem`, always filtered by the key's business, after the key, plan and block checks. Staff read keys and calls through RLS; writes only through `services/voice`. |
| Q111 | When does the agent answer (M21)? | Only when the plan includes voice, billing does not block it (suspended, empty prepaid wallet, usage cap) and the business switched it on (`settings.voice.enabled`, off by default). Errors `QZ_VOICE_BLOCKED`, `QZ_VOICE_OFF`. |
| Q112 | When is a caller verified (M21)? | When the phone, normalised with the business's default country, equals the ticket customer's phone. Every failure answers `not_verified`. Limits: 5 lookups per ticket number per 10 minutes, 60 requests per key per minute. |
| Q113 | Agent notes and callbacks (M21) | An agent note is internal; staff share it by writing a customer note. An agent callback has source `voice`; one open request per ticket. |
| Q114 | When is a call charged (M21)? | Once, when it ends, in the same transaction that marks it ended; ending twice is refused. Ending skips the block check so a call under way is still charged. Only the caller's last four digits are stored. |
| Q115 | Provider webhook (M21) | Not built: a real provider's webhook needs its own signature check. `VoiceProvider` and `SimulatorVoiceProvider` exist; `recordProviderCall` is the path a webhook will use. |
| Q116 | Web call (M21) | `/t/{token}/call` is a placeholder, linked from the tracking page only while voice is on and not blocked. |
| Q117 | Where are the voice screens (M21)? | `/admin/voice` (settings, keys, simulator for `voice.manage`; call log for `voice.read`) and `/callbacks` (`callback.manage`), both on the Admin page, plus a "waiting for a callback" link on the dashboard. This replaces the `/voice` page in spec §8. Hours are seven open/close rows. |
| Q118 | Who sees reports, and which plan (M22)? | `report.read` and `report.export` for admin and manager. Every plan sees reports; CSV and PDF need the plan feature `reportsExport` (`QZ_PLAN_FEATURE`). Reports are reached from the Admin page, not the main menu (keeps the phone menu short). |
| Q119 | Report range (M22) | Two dates in the business time zone, both included; default the last 30 days; at most 366 days. Trend by day up to 31 days, by week (Monday) up to 120, else by month. |
| Q120 | Report definitions (M22) | Received = created in the range; finished = closed in the range; turnaround = days from created to closed for tickets closed as repaired (median, average); revenue = current estimate total (tax included) with a current approval "approved", of tickets closed as repaired in the range; overdue = open and past the expected date (Q17); returning customers = share of customers with a ticket in the range who had one before; workload per technician = open now, received and finished in the range; voice = calls started in the range, billed minutes, cost, balance now. |
| Q121 | How do reports read data (M22)? | Through RLS as the signed-in user (`withActor`). |
| Q122 | Export format (M22) | CSV of `section,label,value` rows plus a per-period table (UTF-8 with BOM, formulas defused); PDF is an A4 summary of the same tables, no charts. |
| Q123 | Platform MRR history (M22) | Replayed from `subscription_events` at each month end: paying from `created` or `reactivated` at the latest price; a trial, suspension or cancellation stops it. This month shows the live MRR (Q103). Growth = companies created per month. The seed backdates the demo companies and their first paid event. |
| Q124 | Demo plans (M21 follow-up) | PhoneDoc (`mobile`) is on Voice, prepaid, with 40 seeded calls and a 2.00 AED balance, so the demo's 6-minute Arabic call blocks it (spec §12, §13 step 10). Falcon Auto (`autocare`) stays the Voice trial M20 seeded (spec §12 says Starter): it shows a trial and an empty-wallet block; the Starter lock is shown by `coolfix`, `demo` and `vehicles`. |
| Q125 | Command bar (M23) | Ctrl/⌘ K or the search button in the menu. Built on the existing dialog with the ARIA combobox pattern; `cmdk` (spec §16) is not installed. It searches through a server action (POST), so a phone number never lands in an address (Q43): tickets by number, phone end or item identifier, customers by name or phone (people who see all customers), and the pages and actions the person may use. A pasted `/s/` address offers to open the scanned ticket. |
| Q126 | Welcome (M23) | `/welcome` is a checklist, not a step-by-step wizard: details (phone or email), logo, colour (not the default blue), label (a label design saved or chosen, read from the audit log), staff (more than one member), first ticket. Each step ticks itself and links to its screen. Only for `business.settings.manage`. No redirect: the dashboard shows a "Get set up" card until all are done or "Skip setup" saves `settings.onboarding.dismissedAt`. The live colour preview stays on the settings and label screens. |
| Q127 | Activity log (M23) | `/admin/audit`, `audit.read` (admin, manager): newest first, 50 a page, paged by the exact timestamp, filter by kind of record; who (staff name, or Platform owner, Voice agent, Customer, System), plain words for common actions (else the key), a link to the ticket, before/after as stored (already masked). Index `audit_log (business_id, occurred_at)`. |
| Q128 | Confirmations (M23) | One `ConfirmDialog`: `ActionForm`'s `confirm` text (billing, platform, voice keys) and the tag and customer link "make new" / "switch off". Removing an item or a photo keeps its inline yes/no; archiving a service type or field asks nothing (it can be undone). |
| Q129 | Loading and empty (M23) | A `loading.tsx` skeleton only for the dashboard: a loading boundary starts streaming with status 200, so a page under it that calls `notFound()` (another business's ticket, a page the role may not open) could no longer answer 404 (Next docs, `loading.md` Status codes); one `EmptyState` for the ticket list (with "New ticket" on the unfiltered list), customers, callbacks, the activity log and "needs doing now". |
| Q130 | Can a customer approve on the tracking page while the ticket is on hold "waiting for customer" (M25 audit)? | Not changed: the engine refuses moves while on hold (M4), so staff release the hold first and the Approve button then shows. To change it, the approval move would need to release the hold in the same transaction. |
| Q131 | How do local Supabase Auth emails (password reset) go through Brevo (M30)? | `pnpm db:start` (`scripts/db-start.ts`) reads `.env.local`: when `SMTP_HOST` is a real server it starts the stack with the `SUPABASE_AUTH_EMAIL_SMTP_*` overrides; otherwise auth mail stays in Mailpit. `supabase/config.jsonc` keeps `auth.email.smtp.enabled: false`, so a fresh checkout never sends real mail. The cloud project sets SMTP in its dashboard (DEPLOYMENT.md). |
| Q132 | May the sender be a Gmail address (M30)? | Allowed for the demo; Brevo may rewrite it and Gmail may file it as spam. Before going live, send from a domain verified in Brevo with DKIM, SPF and DMARC (DEFERRED.md). |
| Q133 | Which AI runs the customer assistant (M31, M32)? | Google Gemini: `gemini-4-live` for the web voice call and a Flash-Lite model for chat, through `fetch` and a plain browser `WebSocket` (no new package). Free tier for the demo only (Google may use free-tier data); billing on before real customers. Research and costs: spec `2026-12-10-customer-assistant-design.md` §2. |
| Q134 | When is the chat offered, is it charged, is it kept (M31)? | Under the same switch as the voice agent (Voice plan, voice on, balance not blocked) and only with `GEMINI_API_KEY`; not charged per message (Flash-Lite costs well under a cent); nothing is stored: the browser keeps the conversation and sends the last 12 messages. A callback booked in the chat is a normal callback request (source `tracking`, note starts "Assistant:"). |
| Q135 | How does the browser capture the microphone for the web call (M32)? | A `ScriptProcessorNode` (deprecated but supported everywhere): the content security policy (nonce + `'strict-dynamic'`) blocks `audioWorklet.addModule`. Audio is downsampled to 16 kHz PCM in the page; replies (24 kHz PCM) play through scheduled buffer sources. Move to AudioWorklet if the policy gains a way to allow one module. |
| Q136 | How is a web call charged, and what if it is never ended (M32)? | By the server clock: `started_at` is set when the ephemeral token is minted, the end is the server time of the end request, capped at 10 minutes; the browser's token counts go to `call_sessions.provider_usage` for cost study only, never billing. A call left open for more than 11 minutes is closed at the cap by the next call start for that company. The end route is exempt from the `/t/` page limit so a hang-up is never refused. The outcome is `callback_requested` when a callback was booked during the call, otherwise `status_given`. The token gives transcription language hints only; no `speechConfig.languageCode` is set (the prompt fixes the reply language). |
| Q137 | How does a new company's first admin get in (M33)? | A one-use Supabase recovery link (`generateLink`, our `/auth/confirm?token_hash=…`), emailed by us through SMTP and shown on screen to copy; 24 h (`otp_expiry` 86400). A new link only while the admin has not set a password (`QZ_ALREADY_SET` after). Other staff keep the temporary password. |
| Q138 | What counts as one AI chat, and what replaces Q134's "not charged" (M34)? | One conversation, counted when the customer sends its first message (`chat_sessions`, no text kept). Standard and Premium include 300 a month; then AED 0.25 each from AI credits (prepaid) or the invoice (usage mode). Chat follows the plan, not the voice switch. |
| Q139 | Voice minutes and existing subscriptions under the three plans (M34)? | Premium includes 100 started minutes a month (current period, ended calls); then the subscription's voice rate (default now AED 1.00). Starter became Basic and Voice became Premium (same rows); each subscription moved to the band that fits its active staff. Prices in spec `2026-12-10-plans-and-signin-link-design.md`. |
| Q140 | Product name spelling (M35)? | "Cue Zone", as the user wrote it with the logo and as the repo is named; it was "QUE ZONE" in `STRINGS.app.name`. |
| Q141 | What does `/` show to someone not signed in (M35)? | A public front page: what the product does, how a job moves, features and the plans on sale (read from the database). Signed-in staff and the platform owner are still sent to their pages. No sign-up form: companies are still created by the platform owner. The site stays `noindex` until the user decides to be found by search engines. |
| Q142 | Can a company change its own plan from Billing (M35)? | No: the plan cards show prices for each team size and mark the current plan; changing plan is still done by the platform owner. |
| Q143 | Default colour of a new company and of the platform portal (M35)? | Cue Zone green `#0a7d5a`; a company's saved colour always wins. |
| Q144 | Which colour do emails use (user request, 2026-12-10)? | The Cue Zone look (dark green header, green buttons, "Powered by Cue Zone") for every email, whatever colour the company picked; the company's name and logo stay in the header. The assistant call and chat are two buttons in their own box. The company colour still styles the app and the tracking page. |
| Q145 | A failed test sends a ticket back to Repair: email the customer "In repair" and "Quality check" again (browser test, 2026-12-10)? | No: each step is emailed once per ticket (`notification_log.payload_redacted.stage`; failed sends do not count). The estimate email now carries the total. |
| Q146 | What does a closed ticket show on the tracking page and to the assistant (2026-12-10)? | "Finished and collected" instead of the last step's label ("Ready for collection"), except for a cancelled ticket; the assistant is told the job is finished and handed back. |
| Q147 | What does "Email sending" on the platform System status page mean (2026-12-10)? | It logs in to the mail server on each visit (no mail sent) and shows "refused" when the login fails, plus the customer emails that failed in the last 7 days. |
| Q148 | When does the "received" email go out (2026-12-10)? | Right after the ticket is saved: `createTicket` dispatches its events after commit, like the other writes. Event dispatch runs one at a time per process (later callers wait for it), so parallel bookings cannot empty the connection pool. |
| Q149 | What does Standard include now that it has the web call (user request 2026-12-11, M36)? | Standard: AI chat and AI web call, 300 chats and 100 voice minutes a month included (the minutes Premium had). Premium: the same plus real AI phone calls (coming soon). Prices are unchanged; the owner can edit them on `/platform/plans`. |
| Q150 | Does the company's voice switch still gate the web call (M36)? | No. The web call and the chat open on plan, billing and the Gemini key. `settings.voice.enabled` (Q111) now governs only phone calls through the agent API, which also needs the plan's `phone` flag. |
| Q151 | Which ticket information may the assistant use (user request 2026-12-11, M37)? | Everything the customer may see plus the work reports: inspection findings, repair log, test results, estimate notes and handover notes (newest version of each row, long text cut). Staff-only notes never reach the model; the note box tells staff that shared notes are what the customer and the assistant see. |
| Q152 | Where does the platform owner change a company's plan (M36)? | Company page, Billing tab, "Change or upgrade plan": the plan picker with the current plan marked, the new price and the difference. Takes effect at once (existing `changePlan`). |
| Q153 | What does Premium's phone calling show before it exists (M36)? | Listed on the plan cards as "Real AI phone calls (coming soon)". |
| Q154 | Who is alerted to a call-back request or a customer message (M38)? | Every staff member who can update tickets sees it in "Customer requests" (count in the menu) and on the ticket; one email goes to the company's contact email from branding, if set. |
| Q155 | How do customer messages work (M38)? | Plain text up to 1000 characters from the tracking page, or passed on by the assistant (`leave_message`), 5 per ticket per hour. Stored as a `callback_requests` row with `kind = 'message'` (not a note), so it shares the queue, the Done button and the security rules. The customer sees their messages and whether each is answered. Staff reply with a shared note or a call. |
| Q156 | Can a staff member mark a customer message as dealt with (M38)? | Yes, like a call-back ("Done"); it leaves the list but stays on the ticket. |
| Q157 | Customer email required (user request 2026-12-11)? | Yes for every new customer (intake and customer form) and when a customer is edited, since status emails and the tracking link go there. Existing customers without one keep working until edited. The intake form shows the field beside name and phone. Seeds use made-up `@example.com` addresses. |
| Q158 | Simpler setup for a new business (user request 2026-12-11)? | `/welcome` is a wizard of four steps in order, one on screen at a time with Back and Next: 1 Business details (name, phone or email, address, and the logo upload on the same step; "Save and continue"), 2 Staff (the Admin, Staff form; a one-person shop presses Next), 3 Label size ("Use this size" on a label; the designer stays in Admin, Labels), 4 First ticket. The colour step is removed from setup; the colour stays in Settings. Every value stays editable in Admin (Settings, Staff, Labels); each step links there. Steps still tick themselves from the data, so the order is a guide, not a lock. Step 1 saves only name and contact (`tenancy.updateBusinessDetails`), so a stored setting the full form would refuse cannot block it. Also: fields that must be filled carry a red star, and a value the server refuses is shown on its own field with the reason (action results carry `issues` with full paths). |
| Q159 | Does the shop hear when a customer approves or declines an estimate (user request 2026-12-11)? | Yes. An `estimate.approved` / `estimate.rejected` event caused by the customer (status page, actor type `customer`) emails the company's branding contact email, like a call-back request (Q154): customer name, ticket number, estimate total, link to the ticket. A decision staff record themselves sends nothing. No contact email: nothing is sent. |
| Q160 | In-app notifications for staff (user request 2026-12-11)? | A bell in the top bar (computer and phone). It lists what customers did: an estimate approved or declined on the status page (only when the customer decided), a call-back request, a message. One alert per event (`staff_alerts`, unique `event_id`), written by the event handler with `withSystem` (`services/alerts` joins the D4 list, like notifications). A person sees an alert only when they can read its ticket (`app.can_read_ticket`), so a technician sees only assigned tickets. The badge counts alerts since the person last opened the bell (`staff_alert_seen`, one row per person; the first time, the last 7 days); opening it marks all as seen. Newest 20 shown; the badge refreshes every minute while the page is visible. No push notifications, no per-alert read state, no sound. |
| Q160 | The phone app sends `X-Business-Id` and lists the user's companies; a user works for one company today (`loadSession` needs exactly one membership). | The bearer path keeps one company per user. `/api/v1/me` lists that one company, so the app's company picker never shows. A different `X-Business-Id` is refused (401). Several companies per user is a separate decision. |

---

## 17. Risks

| # | risk | mitigation |
|---|---|---|
| R1 | Drizzle + RLS mistakes (a query outside `withActor` silently bypasses RLS) | D4 import restriction plus an architecture test; tenancy tests run through `withActor` and PostgREST |
| R2 | Vercel Hobby disallows commercial use | Q3. The code is host-neutral (no Vercel-only APIs); DEPLOYMENT.md lists alternatives |
| R3 | Supabase free-tier pause and limits (500 MB DB, 1 GB storage) | Photo compression; DEPLOYMENT.md notes upgrade triggers; a health check |
| R4 | Library API churn (Next.js major changes, Supabase key naming, Zod/Tailwind majors) | Pin at M1; read current docs before using APIs; record versions in CLAUDE.md |
| R5 | Windows dev environment (paths, line endings, shell scripts) | tsx scripts only, `.gitattributes` LF, no bash in package scripts |
| R6 | Small QR labels hard to scan | 39-char token, short `APP_BASE_URL`, error correction M, ≥ 15 mm QR enforced by a preset check (warn) |
| R7 | QR secret leak or rotation invalidates all tags | `kid` in the token; several secrets accepted; rotation procedure in DEPLOYMENT.md |
| R8 | Personal data leaking into logs, events or audit | `redact()`, audit masking, events carry ids only, a logger capture test |
| R9 | Ticket number race | Atomic counter upsert in the same transaction; a concurrency test |
| R10 | Workflow data edited into an invalid graph | `check-workflow` script/test; guards fail closed |
| R11 | Local Supabase in Docker is heavy on low-RAM machines | Disable unused services (Realtime, Edge runtime, Studio optional) in `supabase/config.jsonc` |
| R12 | Scope creep from the LATER list | LATER items are designs only; any request to build one is a new milestone the user approves |
