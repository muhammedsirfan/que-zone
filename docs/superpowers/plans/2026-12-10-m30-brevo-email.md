# M30 Email through Brevo: plan

**Goal:** status emails and Supabase Auth emails (password reset) leave through Brevo SMTP; the login can be checked
without reading secrets. **Spec:** `docs/superpowers/specs/2026-12-10-customer-assistant-design.md` §4.

## Tasks
1. `scripts/mail-test.ts` (`pnpm mail:test [--to x]`): SMTP login check, optional test message, hints for 454/535,
   timeouts and refused senders; prints no secret.
2. `scripts/db-start.ts` (`pnpm db:start`): when `.env.local` names a real SMTP host, start Supabase with the
   `SUPABASE_AUTH_EMAIL_SMTP_*` overrides; else auth mail stays in Mailpit. `supabase/config.jsonc` gets an
   `auth.email.smtp` block with `enabled: false` (Q131).
3. `scripts/db-env.ts` keeps every variable it does not manage (for `GEMINI_API_KEY` in M31).
4. Docs: PLAN Q131 to Q133, DEPLOYMENT (cloud auth SMTP, rate limit, `mail:test`), DEFERRED (own sending domain,
   Q132), README, CLAUDE.md.

## Checks
- `pnpm mail:test`: login OK against Brevo (done 2026-12-10).
- Restart through `pnpm db:start`: the auth container runs with `GOTRUE_SMTP_HOST=smtp-relay.brevo.com` (done).
- Typecheck, lint, `pnpm test`. No new int tests (no service code changed).
- Left to the user: `pnpm mail:test --to <own inbox>` and a password reset to a real address (seeded users have
  `@demo.test` addresses, which cannot receive mail).
