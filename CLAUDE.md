# Cue Zone: guide for Claude sessions

A configurable multi-tenant ticketing system for service businesses (electronics repair, car service, …).
**The full design is in [docs/PLAN.md](docs/PLAN.md). It is binding.** This file covers how to work and where things stand.

## Resume protocol (do this at the start of every session)
1. Read this file completely, including "Where things stand" at the end.
2. Read `docs/PLAN.md` §0–§2. Then read the section for the next milestone in §15, and every section it references.
3. Run `git log --oneline -5` and `git status` to confirm the state.
4. Open `docs/STATUS.md` (milestone list, dated history, per-module notes, deviations) **only for the area you are changing**, e.g. search it for the module or milestone name. Do not read it whole.
5. Work on **one milestone only**. When it is done, follow the Definition of Done (PLAN §15), add a dated entry at the top of `docs/STATUS.md` "Current status", update "Where things stand" below if the phase or next step changed, commit, summarise, and **stop and wait for the user's "next"**.

Where PLAN says "CLAUDE.md Current status", it now means `docs/STATUS.md`. "Pinned versions" stays in this file.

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
| `pnpm db:start` / `pnpm db:stop` | local Supabase (Docker); auth mail through Brevo when `.env.local` names a real SMTP server (Q131) |
| `pnpm mail:test [--to x]` | check the SMTP login, optionally send one test email (prints no secrets) |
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
- Commits: `feat(mN): …`, `fix(mN): …`, `test(mN): …`, `docs: …`. **No `Co-Authored-By: Claude` line** (user, 2026-12-10); `.claude/settings.json` sets `includeCoAuthoredBy: false`.
- Times: store UTC; display in the business time zone. Money: `amount_minor` + `currency`. Phone: E.164.


### More traps (moved up from the status history)
- **`.env.local` may hold the CLOUD (live site) settings** (it does since 2026-12-10; local values are in `.env.local.bak`). Check `DATABASE_URL` first. While it points to the cloud, never run `test:int`, `check`, `test:e2e`, `db:migrate`, `db:seed` or `db:reset` directly: use `node .scratch/with-local.mjs "<command>"` (loads `.env.local.bak`, refuses a non-local database; `NO_SMTP=1` stops real email). Migrating the cloud is the user's call.
- A constant exported from a `'use client'` file is a client reference on the server: shared constants live in plain modules.
- A `loading.tsx` makes the response stream with 200, so a page under it that calls `notFound()` no longer answers 404. Never add one above such a page.
- Newer Chrome returns a promise from `scrollIntoView`: never write `useEffect(() => el.scrollIntoView())`.
- Drizzle drops the table name in a one-table select: write table names out in correlated subqueries.
- Python edits on Windows must open files with `encoding='utf-8'`.
- After changing SMTP in `.env.local`: `pnpm db:stop && pnpm db:start`, and restart a running dev server.
- The shared Playwright MCP browser can be locked by another session: drive a separate `chromium.launch()` from a scratch script in git-ignored `.scratch/`.

## Rules for common tasks (moved up from the status history)
- The four words (`shared/domain/vocabulary.ts`) are tokens like `{item}` in `STRINGS`. New user-facing text that names a ticket, item, technician or repair must use the token. Server components use `getStrings()`, client components `useStrings()`/`useFill()`; tests import `DEFAULT_STRINGS`.
- Every ticket update adds 1 to `version`. Tests that change workflow rows must restore them (`workflow:check` reads every business).
- A new ticket-scoped table must also be added to `TABLES` in `scripts/seed-backdate.ts`.
- The customer status page may show only what `qr.getPublicStatus` returns; `tenancy.getBranding` is the only source of business name and contact.
- UI: plain words, no jargon; controls at least 44px; one DOM for phone and computer (restyle with CSS); a ticket number is always a `TicketTag`.
- One browser test: `pnpm exec playwright test <name>` (`pnpm test:e2e -- x` runs everything).
- Verifying before a commit: use `set -o pipefail` and join checks and `git commit` with `&&` only.

## Where things stand (details in `docs/STATUS.md`)
- Milestones M1 to M38 are done (latest entry 2026-12-11): tiers and plan picker, assistant knows the work reports, customer requests (call-back alerts, messages); then the four-step setup wizard, red stars on required fields and server errors shown on their fields (Q158). Check `git log` for the branch and whether anything was pushed.
- Staff phone app server work: S1 (bearer sign-in) and S2 (`/api/v1` routes for the app) done 2026-12-11; S3 (push) not started. The app is `../cue-zone-mobile`.
- **Next step:** wait for the user. Deploying = migrate the cloud DB (`.env.local` is cloud; migrations 0033–0034 for the staff bell, Q161, are not on the cloud yet), then push `main` (Vercel builds from GitHub). Open: web call in Chrome with a real microphone; status emails to a real inbox through Brevo; phone calls with an AI agent need a new design; turn on Gemini billing before real customers (Q133).
- **Open before going live:** Q43, Q44, BYPASSRLS check on the cloud project, final `APP_BASE_URL` before labels are printed. Gaps: `docs/DEFERRED.md`. Demo: `docs/DEMO.md`, `docs/DEMO-SCRIPT.md`.
