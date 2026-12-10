# M33 Sign-in link for a new company's admin — Implementation Plan

> Native execution in this session (project process, CLAUDE.md). Steps use `- [ ]`.

**Goal:** a new company's first admin gets a "set your password" email and the platform owner can copy the same link; no temporary password.

**Architecture:** `users/auth-admin.ts` gains `signInLink(email)` (Supabase `generateLink({type:'recovery'})` → our `/auth/confirm?token_hash=…&type=recovery` URL). `services/notifications` gains `sendWelcome({to, adminName, businessName, link})` through the existing email channel. `tenancy/platform.service.ts`: `createBusinessWithAdmin` returns `{ businessId, name, adminEmail, signInLink, emailed }`; new `newSignInLink(platform, businessId, { email: boolean })`.

**Spec:** `docs/superpowers/specs/2026-12-10-plans-and-signin-link-design.md`

## Global Constraints
- Never log or audit the raw email or the link (logger redacts emails; the link is a credential: never logged, never stored).
- All text in `STRINGS`. Link lifetime 24 h (`otp_expiry: 86400`).
- Only for the first admin while `must_change_password` is true; otherwise `QZ_ALREADY_SET` conflict.

## Review Focus
- Email server down: business is still created, success screen says "email not sent, copy the link" (`emailed: false`).
- Making a new link after the admin already chose a password: refused (would let the owner take over the account).
- Duplicate admin email: still `QZ_EMAIL_IN_USE`, nothing created (unchanged behaviour).
- Old link after a new one is made: Supabase invalidates it (one recovery token per user); landing page is forgot-password.
- Link from the copy box works on another device (token_hash flow, not PKCE code).

### Task 1: link + email + service
**Files:** `src/server/services/users/auth-admin.ts`, `users/index.ts`, `notifications/templates.ts`, `notifications/deliver.service.ts` (or new `welcome.ts`), `notifications/index.ts`, `tenancy/platform.service.ts`, `tenancy/index.ts`, `supabase/config.jsonc`, `src/shared/strings/en.ts`, test `tests/integration/platform.int.test.ts` (extend).
- [ ] `signInLink(email: string): Promise<string>` — `admin().generateLink({ type: 'recovery', email })`, URL from `APP_BASE_URL` + `properties.hashed_token`.
- [ ] `sendWelcome(input): Promise<'sent'|'logged'|'failed'>`, template key `welcome` (subject "Set your password for {business}").
- [ ] `createBusinessWithAdmin` uses a random unknown password, then link + email after the transaction; returns `signInLink`, `emailed`.
- [ ] `newSignInLink(platform, businessId, { email })` → `{ link, emailed }`, platform audit `business.signin_link` (no link in audit).
- [ ] Int tests: create returns a link containing `/auth/confirm?token_hash=` and `type=recovery`; `newSignInLink` works while pending and throws `QZ_ALREADY_SET` after `markPasswordChanged`.

### Task 2: screens
**Files:** `src/app/platform/new/new-business-form.tsx`, `src/app/platform/actions.ts`, `src/app/platform/companies/[id]/page.tsx` + new `signin-link.tsx` (client: Copy button with `navigator.clipboard`, "Make a new link", "Email it again"), `DEPLOYMENT.md` note on OTP expiry.
- [ ] Success screen: "We emailed {email} a link to set their password" or the failed note; link in a read-only field with Copy.
- [ ] Company page overview: sign-in link box only while the first admin is pending.
- [ ] typecheck, lint, `pnpm test`, the int test; commit `feat(m33): …`.
