# Cue Zone

Ticketing for service businesses such as electronics repair and car service. Many businesses share one
installation, and each sees only its own data.

Companies sign up on plans, the platform owner runs them from one portal, and everything is ready for an
AI voice agent that answers customers about their repair.

## Feature map

**Staff app** (each company sees only its own data; roles admin, manager, reception, technician)

| Area                | What it does                                                                                                      | Where                                     |
| ------------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Home                | counts per step, what needs doing now, a "Get set up" checklist for new companies                                 | `/dashboard`, `/welcome`                  |
| Intake              | phone lookup, several items per ticket with accessories, custom fields, photos, signature                         | `/tickets/new`                            |
| Tickets             | list with filters, a board by step (drag or "Move to"), "awaiting parts" marker                                   | `/tickets`, `/tickets?view=board`         |
| Workflow            | intake, inspection, estimate (lines and VAT), approval, repair, testing, handover; hold, reopen, full history     | `/tickets/[id]`                           |
| Labels and scanning | one QR label per item, exact-size PDF, label designer; camera or USB scanner from any page                        | `/tickets/[id]/label`, `/scan`            |
| Paperwork           | intake receipt with the customer's tracking QR, handover note (A4 or till roll)                                   | `/tickets/[id]/receipt`, `/handover-note` |
| Customer link       | send, renew or switch off the tracking link; call-back requests                                                   | ticket page, `/callbacks`                 |
| Search              | command bar (Ctrl/⌘ K) for tickets, customers and pages                                                           | everywhere                                |
| Reports             | received, finished, turnaround, revenue, workload, voice; CSV and PDF (Standard and Premium)                                | `/reports`                                |
| Admin               | users, settings and branding, service types, fields, step names, words, label sizes, billing, voice, activity log | `/admin`                                  |

**Customer pages** (no login)

- `/t/{token}`: branded tracking page with a timeline, public notes and the estimate; approve or decline; ask
  for a call back. `/t/{token}/call` is the placeholder for the web call.
- Emails when a ticket is created, changes step, needs approval and is ready (each can be switched off).

**Platform owner** (`/platform`; never sees tickets or customers)

- Overview with revenue, growth and warnings; companies with plan changes, trials, suspend and reactivate,
  wallet top-ups; plans and price bands; business types and the fields they bring.

**Voice readiness** (`/admin/voice`, Premium plan)

- Agent API under `/api/v1/agent/*` with API keys; lookup only when the caller's phone matches; notes and
  call-backs from the agent; per-minute metering into a prepaid wallet; a call simulator and call log.
- A real voice provider is not connected yet: see [docs/DEFERRED.md](docs/DEFERRED.md).

## Run it on your computer (Windows or macOS)

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/), Node 24 and pnpm
(`corepack enable` gives you the pinned pnpm).

```sh
pnpm install
pnpm db:start     # local Supabase in Docker; the first run downloads it
pnpm db:env       # writes .env.local
pnpm db:reset     # creates the tables
pnpm db:seed      # demo companies, staff, tickets, plans and calls
pnpm dev          # http://localhost:3000
```

Sign in at `/w/laptops` as `admin@laptops.test` (or `manager@`, `frontdesk@`, `technician1@`), or at `/login` as
the platform owner `admin@cuezone.ubnhb`. The password is `SEED_DEFAULT_PASSWORD` in `.env.local`. Every demo
login is in [docs/DEMO.md](docs/DEMO.md), and a 5-minute walkthrough is in
[docs/DEMO-SCRIPT.md](docs/DEMO-SCRIPT.md). Emails sent locally land in Mailpit at http://127.0.0.1:54324, unless `.env.local` names a real SMTP server
(Brevo): then `pnpm db:start` sends auth emails through it too, and `pnpm mail:test --to you@example.com` checks it.

**Windows with Smart App Control:** it blocks Next's native compiler, so the scripts use webpack. A one-time
"Application Control policy has blocked this file" warning is expected. After a fresh install, run
`$env:npm_config_registry='https://registry.npmjs.org/'; pnpm typecheck` once so Next can download its
WebAssembly compiler. Leave the security feature on.

**Scanning a label with a phone:** the QR code holds `APP_BASE_URL`. With the default `localhost` only this
computer can open it, and a phone camera needs HTTPS. Demo scanning on the computer (webcam or USB scanner).

## Commands

| command                                      | does                                                                                    |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| `pnpm dev`                                   | development server                                                                      |
| `pnpm build`, `pnpm start`                   | production build and serve                                                              |
| `pnpm lint`, `pnpm typecheck`, `pnpm format` | ESLint, TypeScript, Prettier                                                            |
| `pnpm test`                                  | unit and architecture tests (no database)                                               |
| `pnpm test:int`                              | integration and acceptance tests (needs `pnpm db:start`)                                |
| `pnpm test:e2e`                              | browser tests (needs `pnpm db:start`; run `pnpm exec playwright install chromium` once) |
| `pnpm check`                                 | lint, typecheck, test, test:int                                                         |
| `pnpm db:start`, `pnpm db:stop`              | local Supabase                                                                          |
| `pnpm db:generate`, `pnpm db:custom <name>`  | new migration from the schema, or an empty SQL one                                      |
| `pnpm db:migrate`                            | apply migrations                                                                        |
| `pnpm db:reset`                              | wipe the **local** database and migrate                                                 |
| `pnpm db:seed`                               | demo companies, staff, tickets, plans and calls                                         |
| `pnpm platform:create-admin --email x`       | make a platform owner login                                                             |
| `pnpm provision:business`                    | create a business and its first admin                                                   |
| `pnpm user:create`                           | create a staff user                                                                     |
| `pnpm workflow:check`                        | check that stored workflows make sense                                                  |

## How it is built

Next.js (App Router), TypeScript, Tailwind, Supabase (Postgres, Auth, Storage), Drizzle and Zod.

- `src/app`: screens and thin server actions. They call services and hold no business rules.
- `src/server/services/<module>`: all business logic. Each module has an `index.ts` (its public functions)
  and a `README.md`.
- `src/server/db`: schema and the two ways to reach the database. `withActor` applies row-level security;
  `withSystem` bypasses it and is allowed in only a few places.
- `src/shared`: validation schemas, permissions and every user-facing string.
- `drizzle/`: migrations.
- `tests/`: integration, acceptance, architecture and browser tests.

Two independent layers keep businesses apart: permission checks in the services, and row-level security in
the database.

## Documents

- [docs/PLAN.md](docs/PLAN.md): the design and the reasons for it; §16 lists every decision taken.
- [docs/superpowers/specs/2026-12-09-commercial-platform-design.md](docs/superpowers/specs/2026-12-09-commercial-platform-design.md):
  the commercial platform (plans, billing, labels, tracking, voice readiness).
- [docs/SRS.md](docs/SRS.md): requirements with their status.
- [docs/DEMO.md](docs/DEMO.md) and [docs/DEMO-SCRIPT.md](docs/DEMO-SCRIPT.md): logins and the walkthrough.
- [docs/DEFERRED.md](docs/DEFERRED.md): what is left out on purpose and what is not verified yet.
- [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): putting it online.
