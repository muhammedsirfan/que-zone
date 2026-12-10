# QUE ZONE: guide for Claude sessions

A configurable multi-tenant ticketing system for service businesses (electronics repair, car service, …).
**The full design is in [docs/PLAN.md](docs/PLAN.md). It is binding.** This file covers how to work and where things stand.

## Resume protocol (do this at the start of every session)
1. Read this file completely, then read "Current status" below.
2. Read `docs/PLAN.md` §0–§2. Then read the section for the next milestone in §15, and every section it references.
3. Run `git log --oneline -5` and `git status` to confirm the state matches "Current status".
4. Work on **one milestone only**. When it is done, follow the Definition of Done (PLAN §15), update "Current status", commit, summarise, and **stop and wait for the user's "next"**.

## Golden rules (never break these)
- **Never invent requirements.** If something is unclear, add it to PLAN §16 Open questions with a stated default, use the default, and tell the user.
- **Never reopen a decision in PLAN §2** unless the user asks you to.
- Business logic lives only in `src/server/services/<module>/`. UI and route handlers call only a module's `index.ts`.
- Every service function takes `ActorContext` first. DB work goes through `withActor()` (RLS enforced). `withSystem()` is used only where PLAN D4 allows.
- Permission checks go only through `can()` / `assertCan()`. **Never** check role names in UI or services, except for workflow transition role matching.
- **Only `services/workflow` changes** `stage_id`, `on_hold`, `hold_*`, `resolution`, `closed_at`. A DB trigger and an architecture test enforce this.
- Tenant references use composite foreign keys `(parent_id, business_id)` (PLAN D25).
- `business_id` and RLS on every table (except the D6 allow-list). Each new table needs a cross-tenant test. Every RLS migration runs `revoke all … from anon, authenticated` and then the exact grants (D24). App tables are never exposed through the Supabase Data API (D23).
- Under RLS, `INSERT/UPDATE … RETURNING` must also pass the SELECT policy. Audit, event and notification-log writes never use `.returning()`.
- Append-only: notes, history, audit, stage records. A correction is a new row with `supersedes_id`.
- All user-facing text goes in `src/shared/strings/en.ts` (`STRINGS`). No literal strings in TSX.
- Zod schemas live in `src/shared/schemas` and are used on both client and server.
- **Personal data:** never log, emit or audit a raw phone or email. Use `logger` (it redacts). `console.*` is forbidden.
- Seed data lives only in `scripts/seed.ts`. Product defaults for new businesses live in `services/tenancy/defaults/`.
- No secrets in the repo. Every env var goes in `.env.example` with a placeholder. App runtime vars are validated in `src/server/env.ts`; script-only vars are checked in their script.
- Never use `drizzle-kit push`. Change the schema through `pnpm db:generate`, plus `pnpm db:custom <name>` for SQL (RLS, functions, triggers).
- Before using a library API you are unsure about, read its current docs. Do not rely on memory (Next.js, Supabase SSR, Drizzle, Zod, Tailwind and shadcn change often).
- Do not push to a remote or deploy unless the user asks.
- **Never upgrade pinned packages (especially Next) without the user's approval.** If the Next CLI prints an upgrade reminder (AGENTS.md says to follow it), pass it to the user instead. A new Next version also needs a new WebAssembly compiler download on this machine.

## Stack
Next.js App Router · TypeScript strict · Tailwind + shadcn/ui · Supabase (Postgres, Auth, Storage, RLS) · Drizzle ORM (postgres-js) · Zod · react-hook-form · Vitest · Playwright · pnpm · tsx scripts. Local DB is the Supabase CLI in Docker.

### Pinned versions (from M1)
| package | version |
|---|---|
| node / pnpm | 24 / 12.21.0 |
| next / react | 16.5.1 / 19.3.1 |
| typescript / eslint | 5.9.3 / 9.39.5 (ESLint 10 breaks eslint-config-next plugins) |
| drizzle-orm / drizzle-kit | 0.45.4 / 0.31.11 |
| @supabase/ssr / supabase-js / supabase CLI | 0.12.7 / 2.120.0 / 3.5.0 |
| zod | 4.6.7 |
| tailwindcss | 4.3.3 |
| qrcode / @types/qrcode | 1.5.4 / 1.5.6 |
| pdf-lib / jsqr (M16) | 1.17.1 / 1.4.0 |
| nodemailer / @types/nodemailer (M18) | 10.6.5 / 8.0.2 |
| vitest / @playwright/test | 5.1.2 / 1.65.2 |

## Local setup
1. Start Docker Desktop. 2. `pnpm install` 3. `pnpm db:start` 4. `pnpm db:env` (writes `.env.local`)
5. `pnpm db:reset` 6. `pnpm db:seed` 7. `pnpm dev`
Sign in as `admin|manager|reception|technician@demo.test` with `SEED_DEFAULT_PASSWORD` from `.env.local`.

## Traps already hit (read before touching tooling)
- **Windows Smart App Control blocks Next's native compiler.** Keep `--webpack` in `dev`/`build`. A one-time warning "Application Control policy has blocked this file" is expected. After a fresh `pnpm install`, run once with the variable set so Next can download its WebAssembly compiler (PowerShell: `$env:npm_config_registry='https://registry.npmjs.org/'; pnpm typecheck`). Never ask the user to disable security features.
- **Auth cookies are httpOnly.** There is no browser Supabase client with a session. M3 photo uploads must use the signed-upload token only.
- Next 16 uses `src/proxy.ts` (not middleware). Read `node_modules/next/dist/docs/` before using Next APIs (see AGENTS.md).
- Supabase config is `supabase/config.jsonc`. Do not switch to the "experimental stack" the CLI advertises without asking.
- Custom SQL migrations need `--> statement-breakpoint` between statements.
- Drizzle wraps Postgres errors: the database message is on `error.cause`.
- Zod 4: nested object defaults need `.prefault({})`.
- A new tenant table needs: RLS + grants in a custom migration, composite foreign keys, and a row in `tests/fixtures/data.ts` `fillTables` (AT4 fails otherwise).
- Do not import `tenancy.ts` from `columns.ts` (import cycle breaks drizzle-kit); `businessId` is in `business-id.ts`.
- `next typegen` provides the global `PageProps` / `LayoutProps` types.

## Commands (defined in M1; Windows-safe, no bash)
| command | does |
|---|---|
| `pnpm dev` | Next dev server |
| `pnpm build` / `pnpm start` | production build and serve |
| `pnpm lint` / `pnpm typecheck` / `pnpm format` | ESLint / `tsc --noEmit` / Prettier |
| `pnpm test` | unit + architecture tests (no DB) |
| `pnpm test:int` | integration + acceptance tests (needs `pnpm db:start`) |
| `pnpm test:e2e` | Playwright (needs local Supabase + seed) |
| `pnpm check` | lint + typecheck + test + test:int |
| `pnpm db:start` / `pnpm db:stop` | local Supabase (Docker) |
| `pnpm db:env` | write `.env.local` from the running local stack |
| `pnpm db:generate` | drizzle-kit generate from schema |
| `pnpm db:custom <name>` | new empty custom SQL migration |
| `pnpm db:migrate` | apply `drizzle/` migrations |
| `pnpm db:reset` | wipe local DB, then migrate |
| `pnpm db:seed` | dev seed (demo businesses and users) |
| `pnpm provision:business` | create a tenant from defaults plus its first admin |
| `pnpm user:create` | create a staff user |
| `pnpm workflow:check` | validate workflow rows |

## Conventions
- Files `kebab-case.ts`. React components `PascalCase.tsx`. DB columns `snake_case`, TS fields `camelCase` (Drizzle maps them).
- Module layout: `index.ts` (public API), `README.md`, `*.service.ts`, `*.repo.ts`, `*.dto.ts`. Import other modules only via `index.ts`.
- Server actions are thin: parse → service → `toActionResult` → `revalidatePath`.
- Errors: throw `AppError` subclasses (`src/server/lib/errors.ts`). Codes are `QZ_*`.
- Tests: unit tests colocated `*.test.ts`. Integration tests in `tests/integration/*.int.test.ts`. Acceptance tests in `tests/acceptance/`. E2E in `tests/e2e/*.spec.ts`. Each test creates its own business through fixtures (no shared state, no truncation).
- Commits: `feat(mN): …`, `fix(mN): …`, `test(mN): …`, `docs: …`, ending with the attribution trailer the harness provides.
- Times: store UTC; display in the business time zone. Money: `amount_minor` + `currency`. Phone: E.164.

## Milestones
- [x] M1: Setup, CI, auth, roles/permissions tables
- [x] M2: Schema, migrations, RLS, seed data, multi-tenant tests
- [x] M3: Customers, tickets, intake form with photos, audit log
- [x] M4: Workflow engine: stages, transitions, history, on-hold flag, events
- [x] M5: Inspection, estimate, approval screens
- [x] M6: Repair, testing, handover screens
- [x] M7: Dashboard, search, filter
- [x] M8: QR token, label presets, print page, customer status page
- [x] M9: Installable PWA shell, hardening, README, deployment guide
- [x] M10: Staff app redesign and branding (user request after M9)
- [x] M11: Generic and customisable businesses: templates, custom fields, own words, service types, step names (user request after M10)
- [x] M12-ui: UI polish (stat cards, step bars, softer cards, branded login), branch `m12-ui-polish`; only typecheck, lint and screenshots run, e2e not re-run (user asked for light testing). Platform admin is M13 (done).
- [x] M13: Platform owner portal `/platform` (create a business from a type plus its first admin, temporary password shown once) and the `laptops` showcase business with 5 logins and 32 tickets. Branch `m13-platform-admin`, from `m12-ui-polish`. Only typecheck, lint, `pnpm test` and a manual sign-in pass of each role were run; int and e2e tests not re-run.

- [ ] M14 to M24: Commercial platform (approved 2026-12-09). Design: `docs/superpowers/specs/2026-12-09-commercial-platform-design.md` (§10 lists the milestones). Branch `m14-commercial`.
  - [x] M14 branding, dark mode, demo companies · [x] M15 multi-item intake · [x] M16 labels and scanning · [x] M17 board, estimates, handover · [x] M18 tracking and email · [x] M19 business types and labels (added 2026-12-10, spec §17) · [x] M20 plans, billing, Super Admin · [ ] M21 voice readiness · [ ] M22 reports · [ ] M23 UX polish, onboarding · [ ] M24 harden, README, demo script

## Current status
- **ACTIVE WORK (read first):** commercial platform, **M21 next: voice readiness** (spec §17 renumbering: "Full int + e2e run in M23" means M24). Email provider is Brevo SMTP (documented in `.env.example` and DEPLOYMENT.md; user sends the details later). M20 done: global `plans`, `plan_bands` (migration 0020 seeds Starter and Voice, three AED bands each); tenant `subscriptions`, `subscription_events`, `voice_wallets`, `wallet_ledger`, `invoices` (staff read own rows only; every write in `services/billing` with `withSystem`, Q102); permissions `billing.read`, `billing.topup` (admin); actor type `platform`. `services/billing`: plans/bands (overlap check), start/change plan/extend trial/suspend/reactivate/voice settings, `getEntitlements` (status, features, staff limit, voice blocked, warnings), `assertStaffRoom` (`QZ_PLAN_LIMIT`, called by `createStaffUser`), wallet `topUp`/`topUpByPlatform`/**`chargeVoice(businessId, {seconds, callSessionId})` ready for M21** (row lock; prepaid or usage with cap), `runBilling`/`markInvoicePaid`, simulated `PaymentProvider`s. `services/platform`: `getOverview` (MRR, trials, due, suspended, needs attention) and `getCompany` (counts only, never ticket data). Screens: `/platform` overview, `/platform/companies/[id]`, `/platform/plans`, plan choice on New company; `/admin/billing` for staff; staff layout shows a "suspended" page and a warning line (users with `billing.read`); users page shows the staff limit. Generic client `components/app/action-form.tsx` (a server page may pass only text to it). Seed: `scripts/seed-billing.ts` (laptops voice + wallet, autocare voice trial, mobile/coolfix starter, coolfix overdue, demo/vehicles trials). Q101 to Q108. Tried in a headless browser: overview, company page, plans, new company, `/admin/billing`, users. Not tried: clicking each platform form (covered by `billing.int.test.ts`); e2e not run. M19 done: global `business_types`, `business_type_fields`, `platform_audit_log` (migration 0018 seeds six types: electronics, laptops, mobile, vehicles, appliances, other; D6 lists updated in three tests); `businesses.business_type_id`; `custom_field_definitions.from_business_type`. `services/tenancy/business-types.service.ts` (platform CRUD, `copyFieldsToCompanies`, `loadTypeForProvisioning`; M20 may move it to `services/platform`). Provisioning with a type key (`template`) reads the database: words, one service type, one label design from `presetForSize`, fields; without a key the two-type defaults stay (Q100). `TEMPLATES` removed; "add a service type" starts from a business type (`fromBusinessType`). Screens `/platform/business-types` (+ `[id]`), platform nav; New company picks an active type (`businessTypeId`). Labels: print page chooses design, size (`COMMON_LABEL_SIZES` or custom), items and copies, passed to the PDF route (`LabelPrintOptionsSchema`, `resized`); QR drawn by `shared/labels/qr.ts` (`qrSvg`, `qrMatrix`, `qrPixels`) with layout `qrColor` (dark only) and `qrLogo` (level H, checked by `labels/qr-check.ts` with jsQR); receipt tracking QR uses the default design's QR style. Fixed: Drizzle drops the table name in a one-table select, so correlated subqueries must write table names out (platform staff count was always 0). Q92 to Q100. Tried in a headless browser: business type list and edit, new-company type list, label page with a chosen size. Not tried: QR logo printed on a real printer; e2e not run (`service-types` spec may need the new "start from" values). Python edits on Windows must open files with `encoding='utf-8'`. M18 done: customer link `/t/{token}` is its own token (`track:` HMAC, `tickets.tracking_version`/`tracking_revoked_at`; `qr.getTrackingUrl`/`regenerateTracking`/`revokeTracking`/`trackingUrl`); the sticker no longer opens it (Q88). `services/tracking`: `getView` (timeline of public labels, public notes only, current estimate lines, callback state), `decide` (actor kind `customer` inside `withCustomerScope`, which `withActor` joins; role `customer` on the two Approval moves via migration 0015 + defaults; `approvals.channel`), `requestCallback`, `listCallbacks`, `markCallbackDone` (table `callback_requests`). Ticket page `TrackingPanel` (copy, email, regenerate, switch off, call-me requests); receipt shows the tracking QR (Q68). `services/notifications`: `NotificationChannel`, `EmailChannel` (nodemailer), `LogChannel` (no `SMTP_HOST`), SMS/WhatsApp stubs, `renderEmail` templates, `handleEvent` subscribed lazily in `events/subscribers.ts` for `ticket.created`/`ticket.stage_changed`, switches `settings.notifications`, dedupe by `notification_log.event_id`, `sendTrackingLink`. Integration tests force `SMTP_HOST=''`. Password reset: `/forgot-password` → Supabase email → `/auth/confirm` → `/account/password`. Local email: `supabase/config.jsonc` `local_smtp` on (SMTP 54325, web http://127.0.0.1:54324); `pnpm db:env` writes `SMTP_*`; a running dev server must be restarted to pick them up. Q87 to Q91. Tried by hand: all five emails and the reset email arrive in Mailpit; the tracking page approve + callback with a headless browser. Not tried: clicking the reset link through to a new password in a browser; e2e not run (specs now use `getTrackingUrl`). Possibly pre-existing hydration attribute warning on `/t/` in dev. M17 done: board at `/tickets?view=board` (`ticket-board.tsx`, drag or "Move to" select, `boardMoveAction` calls `transition` and opens the ticket when refused); `parts` filter and "Awaiting parts" badge (`holdReason` on `TicketSummary`); `estimate_lines` + `estimates.subtotal_minor/tax_rate_bp/tax_minor` (`amount_minor` stays the total; `shared/domain/estimate.ts` does the maths; rate is `settings.tax.rateBp`, edited in admin settings; old `amount` input still works); `handover_item_checks` + close guard `all_items_checked` (added to existing handover steps by migration 0013, to new businesses by the defaults), `records.setHandoverCheck`/`scanHandoverItem`, `HandoverChecklist` on the ticket page; print pages `/tickets/[id]/receipt` and `/handover-note` (`?format=a4|thermal`). Q83 to Q86. The receipt has no tracking QR yet (needs the M18 token). The tick uses `handover.record` (no `handover.check` key). Test fixture `record.handover` ticks all items; a raw `estimates` insert needs `subtotalMinor`. Board drag not tried with a real mouse (select path only); e2e not run. M16 done: the QR holds the staff address `/s/{token}` (`src/app/(public)/s/[token]`, outside the staff layout so a signed-out scan goes to `/login?next=` and back); `qr.resolveScan` reads through RLS; `/t/{token}` still accepts the same token until M18 (Q77). One label per item (`getLabelData().labels[]`), `label_presets.layout` (`LabelLayoutSchema`), one shared geometry `src/shared/labels/geometry.ts` drawn by `components/app/label-view.tsx` (print page, designer preview) and `services/labels/pdf.ts` (pdf-lib, Helvetica, unencodable text becomes `?`, Q78); PDF at `/tickets/[id]/label/pdf` through `PrinterAdapter`/`BrowserPdfAdapter`; designer with live preview and "make default" at `/admin/label-presets`; `/scan` (BarcodeDetector if it reads QR, else jsQR; input for USB scanners) and a global `ScanListener` in the staff layout (`src/shared/scan/`). Q77 to Q82. The label PDF downloads (`attachment`). The camera path was not tried with a real camera (headless browser only), nor the PDF on a real label printer. Browser specs that build a status-page path from `getTagUrl` now swap `/s/` for `/t/`; `qr`, `label-preset`, `a11y`, `custom-fields`, `headers` and `settings` pass (the M14 logo input also got a label for axe). M15 done: `ticket_items` (soft delete, `tickets.item_*` and `problem_description` are a deprecated mirror of the first live item, kept in step by `syncMirror` in `services/tickets/items.service.ts`); `IntakeSchema.items[]` + `intakeNote`; item, custom field and photo edits need `ticket.update` and lock + bump `version`; the edit window is `workflow.editWindow` (before Repair; remove before Estimate); signature = photo kind `signature`; search matches any item identifier. Q72 to Q76. E2E was not run in M15: item details moved from the details panel (now titled "About the job") into the items panel, and the intake form now has item rows, so `intake`, `full-flow` and `custom-fields` specs may need updating in M23. (M14 done: logo upload in public bucket `brand-assets` via `tenancy.uploadLogo`, favicon, `ThemeToggle` + next-themes with the CSP nonce, `/w/{slug}` sign-in, seed split into `scripts/seed-company.ts` + `scripts/seed-data/*` + `scripts/seed-backdate.ts`; a new ticket-scoped table must be added to `TABLES` in seed-backdate.ts), on branch `m14-commercial`. The design doc above is binding and overrides the PLAN §2 decisions it lists in its §3. **Process (user, 2026-12-09):** for each milestone, write `docs/superpowers/plans/2026-12-09-mNN-<name>.md` (short, one milestone), build it natively in this session (no subagents), run typecheck + lint + `pnpm test` + that milestone's new int tests, commit `feat(mNN): …`, tick it here, then go straight on to the next milestone. Full int + e2e run in M24. The user wants to be told when to clear the chat: say so at the end of each milestone (a new chat resumes from this file). Everything except a real AI voice provider must be ready.
- **Phase:** M11 complete (2026-12-09), on branch `m11-generic-business` (not merged to main, nothing pushed or deployed). Agreed order next: M12 platform admin (a super admin who creates businesses from a template and their first admin; cannot see tickets), then M13 client-level UI, then the AI voice agent. Each needs its own design the user approves.
- **Verified:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (104), `pnpm test:int` (253), `pnpm test:e2e` (82 + 2 skipped by design), `pnpm db:reset && pnpm db:seed`, `pnpm workflow:check`. CI not yet run (nothing pushed).
- **Not verified:** Lighthouse (Q50), installing in Chrome by hand, printing on a real label printer, and `docs/DEPLOYMENT.md` against a cloud project.
- **BYPASSRLS check:** local `postgres` role has `rolbypassrls = true`; FORCE RLS stays. Re-check on a cloud project (M9).
- **UI conventions (user wants it easy to understand):** `components/app/{panel,stage-track,step,main-nav,app-header,ticket-list,ticket-tag}.tsx`; neutral greys plus the business colour (`--brand-primary`, set by the staff layout from `getBranding`, dark enough for white text); system font; controls at least 44px; one DOM for phone and computer (restyle with CSS, never duplicate a ticket link); a ticket number is always a `TicketTag`; the ticket page's focus is the step track and the "Next step" box (`tickets/[id]/next-step.tsx`). Plain words, no jargon.
- **Next step:** the web call feature (customer gets an email link at ticket creation, picks English/Hindi/Arabic, talks to an AI voice agent that answers from the ticket status and notes). Not designed yet; needs an email provider and a design the user approves (PLAN R12). Demo accounts are in `docs/DEMO.md`.
- **Platform owner (M13):** `server/auth/platform.ts` guards `/platform` (outside the `(staff)` layout); the service is `services/tenancy/platform.service.ts` and takes a `PlatformContext`. `pnpm platform:create-admin --email x` makes the owner; `pnpm db:seed` makes `super@platform.test`. The owner login must never get a membership.
- **Generic businesses (M11):** `services/fields` owns custom field definitions (values in `tickets.custom_fields`, validated by `buildValuesSchema` in `shared/schemas/fields.ts`); templates are in `services/tenancy/defaults/templates.ts`. The four words (`shared/domain/vocabulary.ts`) are tokens like `{item}` in `STRINGS`: server components use `getStrings()` (`server/auth/words.ts`), client components `useStrings()`/`useFill()` (`components/app/vocabulary.tsx`); tests import `DEFAULT_STRINGS`. A new user-facing text that names a ticket, item, technician or repair must use the token. To run one browser test use `pnpm exec playwright test <name>` (`pnpm test:e2e -- x` runs everything).
- **Open before going live:** Q43 (phone numbers in search addresses and hosting logs), Q44 (the host must set `x-forwarded-for`), the BYPASSRLS check on the cloud project, and `APP_BASE_URL` must be final before labels are printed.
- **Hardening:** the content security policy is built in `src/server/security/csp.ts` and set in `src/proxy.ts`; every page renders per request (`connection()` in the root layout) so scripts get the nonce. Browser tests raise the login limits and lower the scan limit in `playwright.config.ts`; a test that opens `/t/` calls `resetScanLimit`.
- **Tags and labels:** the status page may show only what `qr.getPublicStatus` returns. `tenancy.getBranding` is the only source of business name and contact. Test the print layout with `page.pdf` after `emulateMedia({ media: null })`.
- **Records:** `services/records` owns which step each record belongs to (`KINDS`); the screens read `canAdd`/`canChange` from `listRecords` and hold no stage rules. `tickets/[id]/stage-panel.tsx` picks the form.
- **Reminders:** every ticket update adds 1 to `version`. Tests that change workflow rows must restore them (`workflow:check` reads every business). When verifying before a commit, use `set -o pipefail` and join checks and `git commit` with `&&` only.
- **Local setup note:** the demo password in `.env.local` was set to 8 characters by request; Supabase refuses shorter ones.
- **Deviations from plan:** M1: D25–D27, `withUser()`, `db:env`, shadcn `field`, no `server/lib/ids.ts`. M2: D28, D29; `next_ticket_seq()` takes no argument; photo storage reads also require ticket access; `ticket_photos` UPDATE limited to `deleted_at`. M3: a customer's tickets come from `tickets.listTickets({ customerId })`; `updateTicket`, `photos.removePhoto` and `audit.listForEntity` are not built; storage signs view URLs in batches; Next's server-function logging is off. M4: `transition` returns a small `TicketState`, not a `TicketSummary` (avoids a module cycle); added `workflow.listStages`, `listHistory`, `recordAssigned`; stage records join the timeline in M5; editing item details at intake (§10.1) is not built. M5: `recordApproval` takes `then` with `expectedFromStageKey`/`expectedVersion` (stale protection) and `decidedAt` as business wall-clock time; `AvailableTransition` carries `approvalDecision`; `listRecords` returns `{ current, previous }` per type; M6: `AvailableTransition.needs` replaced `approvalDecision`; added `workflow.getCurrentStep`; all AT3 cases are in `at3-role-matrix.int.test.ts` (permissions without a service yet are listed in its header). M7: `services/ratelimit` built early (the API needs it); paging is by ticket number (`before`), not creation time; API routes answer `{ ok, data }` through `src/app/api/v1/respond.ts`; `tickets.listTickets` takes `ids`. M8: `qr.regenerate`/`revoke` are named `regenerateTag`/`revokeTag`; `getPublicStatus` returns `{ business, ticket }`; the 429 comes from the proxy; one "Admin" menu entry replaces "Users". M9: the content security policy is set in the proxy, not `next.config`; inline styles are allowed (Q49); added `/api/health` (Q51); Lighthouse not run (Q50). M10: Q48 rewritten and Q52–Q55 added; assigning a technician saves when the choice settles, with no save button.
- **Known issues:** custom field values cannot be edited after intake (Q57); photo upload from another device on the network needs `NEXT_PUBLIC_SUPABASE_URL` to be reachable from it. Item details cannot be edited after intake and photos cannot be removed (not built since M3).
