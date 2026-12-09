# QUE ZONE

Ticketing for service businesses such as electronics repair and car service. Many businesses share one
installation, and each sees only its own data.

**What it does**

- Staff sign in with a role (admin, manager, reception, technician).
- Reception takes in an item with the customer's details and photos.
- A ticket moves through intake, inspection, estimate, approval, repair, testing and handover.
- Every change is kept in a history that cannot be edited.
- Each ticket has a QR label. Customers scan it to see the status; staff scan it to open the ticket.
- Search, a dashboard, and settings for the business, label sizes and service types.
- Installs on a phone or computer like an app. It needs a connection to work.

## Run it on your computer (Windows or macOS)

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/), Node 24 and pnpm
(`corepack enable` gives you the pinned pnpm).

```sh
pnpm install
pnpm db:start     # local Supabase in Docker; the first run downloads it
pnpm db:env       # writes .env.local
pnpm db:reset     # creates the tables
pnpm db:seed      # two demo businesses with sample tickets
pnpm dev          # http://localhost:3000
```

Sign in as `admin@demo.test`, `manager@demo.test`, `reception@demo.test` or `technician@demo.test`. The
password is `SEED_DEFAULT_PASSWORD` in `.env.local`.

**Windows with Smart App Control:** it blocks Next's native compiler, so the scripts use webpack. A one-time
"Application Control policy has blocked this file" warning is expected. After a fresh install, run
`$env:npm_config_registry='https://registry.npmjs.org/'; pnpm typecheck` once so Next can download its
WebAssembly compiler. Leave the security feature on.

**Scanning a label with a phone:** the QR code holds `APP_BASE_URL`. With the default `localhost` only this
computer can open it.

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

The design and the reasons for it are in [docs/PLAN.md](docs/PLAN.md). To put it online, see
[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
