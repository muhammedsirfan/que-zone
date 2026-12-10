# Putting QUE ZONE online

This guide has not yet been followed against a real cloud project. Treat the first run as a trial, with test
data, and correct the guide where the Supabase or host screens differ.

## Before you start

- **Choose the final web address.** It is printed inside every QR label. Changing it later breaks the labels
  already stuck on items.
- **Check the terms.** Vercel's free Hobby plan does not allow commercial use. The app uses nothing specific
  to Vercel: any host that runs a Node.js server works (a paid Vercel plan, Render, Railway, Fly.io, or your
  own server with `pnpm build && pnpm start`).
- **Phone numbers in logs.** Searching tickets by phone puts the number in the page address, so the host's
  access logs will contain it. Decide whether that is acceptable (docs/PLAN.md, Q43).

## 1. Create the Supabase project

1. Create a project near your users and save the database password.
2. **API settings: remove `public` from the exposed schemas.** This is required. The app's tables must not be
   reachable through Supabase's Data API.
3. **Authentication settings:** turn off new user sign-ups, turn off anonymous sign-ins, and set the minimum
   password length to 8.
4. Note the project URL, the publishable key and a secret key.
5. From the connection screen, note two connection strings:
   - the **transaction pooler** (port 6543) for `DATABASE_URL`;
   - the **direct** connection, or the session pooler if your network has no IPv6, for `DIRECT_DATABASE_URL`.

## 2. Set the environment variables

| variable | value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | publishable key |
| `SUPABASE_SECRET_KEY` | secret key. Server only |
| `DATABASE_URL` | transaction pooler string |
| `DIRECT_DATABASE_URL` | for migrations only; the running app does not need it |
| `APP_BASE_URL` | the final address, for example `https://tickets.example.com` |
| `QR_SECRETS` | `a:` followed by 32 random bytes in base64 |
| `QR_ACTIVE_KID` | `a` |
| `IP_HASH_SECRET` | another 32 random bytes in base64 |

Email (optional; without `SMTP_HOST` emails are only written to the log). With **Brevo**:

| variable | value |
|---|---|
| `SMTP_HOST` | `smtp-relay.brevo.com` |
| `SMTP_PORT` | `587` |
| `SMTP_USER` | the SMTP login shown in Brevo under SMTP & API (looks like `xxxx@smtp-brevo.com`) |
| `SMTP_PASSWORD` | a Brevo **SMTP key** (not the API key) |
| `SMTP_FROM` | a sender address you verified in Brevo, for example `noreply@yourdomain.com` |

Also set Supabase Auth to send its password-reset email through the same SMTP server (Project settings,
Authentication, SMTP settings: host, port 587, the same login and SMTP key, sender = `SMTP_FROM`), or
Supabase's own low limit applies. Raise the auth email rate limit there too (the default is 30 an hour).
Set **Email OTP expiration** to 86400 seconds (Authentication, Providers, Email): a new company admin's
"set your password" link (M33) uses it and should last 24 hours. Add `APP_BASE_URL/auth/confirm` to the
allowed redirect URLs.
Check the settings from any machine with the env file: `pnpm mail:test` (log in only) or
`pnpm mail:test --to you@example.com` (sends one message). Send from a domain verified in Brevo, not a Gmail
address, or the mail may land in spam.

Optional: `STATUS_PAGE_LIMIT` (default 30), `LOGIN_IP_LIMIT` (10), `LOGIN_EMAIL_LIMIT` (5), all per minute.
Do not set `SEED_DEFAULT_PASSWORD`, and never run `pnpm db:seed` against the live database.

To make a random value:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Keep a copy of `QR_SECRETS` somewhere safe. If it is lost, every printed label stops working.

## 3. Create the tables

The scripts read `.env.local`, and variables already set in your terminal win over it. Run these steps from a
clean checkout that has **no** `.env.local`, with all the variables above set in the terminal, so that no
local value is used by mistake.

```sh
pnpm install --frozen-lockfile
pnpm db:migrate
```

**Run the row-level security check.** In the Supabase SQL editor, and once through each of your two
connection strings, run:

```sql
select rolname, rolbypassrls from pg_roles where rolname = current_user;
```

`rolbypassrls` must be `true`. If it is `false`, stop: business creation and the customer status page would
see no rows. See the BYPASSRLS note in docs/PLAN.md §15 (M1) for the two ways to fix it.

## 4. Create the first business

```sh
pnpm provision:business --name "Acme Repair" --slug acme --admin-email owner@acme.example --admin-name "Asha"
```

Optional: `--timezone Asia/Dubai --currency AED --country AE --prefix QZ`. The temporary password is shown
once; the admin must change it at first sign-in. Add more staff in the app under Admin, then Users.

## 5. Deploy the app

Build with `pnpm build` and start with `pnpm start`, using Node 24. Serve it over HTTPS only.

**The host must pass the visitor's address.** The sign-in and tag-scan limits read the first entry of
`x-forwarded-for`, then `x-real-ip`.

- On a managed host, confirm in its documentation that it **replaces** `x-forwarded-for` with the real
  address.
- Behind your own proxy, make it **replace** the header, for example in nginx
  `proxy_set_header X-Forwarded-For $remote_addr;`. If visitors can set the header themselves, they can
  avoid the limits. If nobody sets it, all visitors share one limit.

## 6. Check the live site

1. Sign in as the admin and set the business name and contact details under Admin, then Business settings.
2. Create a ticket with a photo.
3. Print one label, check its size, and scan it with a phone that is **not** signed in. You should see the
   status page without internal details.
4. Install the app from Chrome's menu on a phone and on a computer.
5. Open `/api/health`. It answers `{"ok":true}` when the app can reach the database.
6. Run Lighthouse in Chrome (mobile, performance) on the ticket list and on a status page. The target is 80
   or higher.

## Looking after it

### Backups

Do not assume the free plan keeps backups you can restore. Schedule your own:

- a `pg_dump` of the whole database, **including the `auth` schema** (staff accounts live there), and
- a copy of the `ticket-photos` storage bucket. A database dump does not contain the photos.

Store them away from the project, encrypted, because they hold customers' personal data. Practise a restore
into a second project before you rely on them.

### Free plan limits

A free Supabase project pauses after a period without activity, and has limits (about 500 MB of database and
1 GB of file storage). Check the current figures. An uptime monitor calling `/api/health` tells you when the
site is down. It also touches the database, which may delay pausing; check Supabase's current rules. Move to a paid plan when the business depends on it, or
when storage approaches the limit.

### Updating

```sh
pnpm install --frozen-lockfile
pnpm db:migrate     # first
pnpm build          # then deploy
```

Back up before a migration. Run the tests on your computer before deploying.

### Changing secrets

- **QR signing key:** add a new entry, for example `QR_SECRETS=a:OLD,b:NEW`, set `QR_ACTIVE_KID=b` and
  redeploy. New labels use `b`; old labels keep working while `a` is listed. Remove `a` only when its labels
  no longer matter, or at once if it leaked (then print new labels for open tickets).
- **Supabase secret key:** create a new one, update the variable, redeploy, then delete the old one.
- **Database password:** reset it in Supabase, update both connection strings, redeploy.
- **`IP_HASH_SECRET`:** change at any time. The only effect is that the current limit counts start again.

### One tag, not all of them

If one label is lost or copied, open the ticket and choose "Make a new tag" or "Switch tag off".
