# Sign-in link for new company admins, and three plans with credits (design)

Approved by the user on 2026-12-10 ("okay proceed"). Milestones: M33 (sign-in link), M34 (plans and credits).

## Why
- A temporary password shown once on the platform screen has to be passed on by hand and is easy to lose.
  The admin should get an email, open a link, choose their own password and from then on sign in with
  their email. The platform owner also needs a copy of the link to send another way (WhatsApp, etc.) in
  case the email does not arrive.
- The product is sold in three tiers so a shop pays only for the AI it uses: Basic (tickets only),
  Standard (+ AI chat), Premium (+ AI chat and AI voice). Each tier is priced by staff count. Usage over
  what the plan includes is paid with prepaid credits.

## Goals
1. New company: no temporary password. The admin gets a "set your password" email; the success screen
   shows a Copy link button and whether the email went out.
2. Company page (platform): "Sign-in link" box: make a new link (copy it) and email it again, while the
   first admin has not yet set a password.
3. Plans Basic / Standard / Premium with bands 1-3, 4-7, 8-10 staff (AED a month):

   | Staff | Basic | Standard | Premium |
   |---|---|---|---|
   | 1-3 | 149 | 249 | 449 |
   | 4-7 | 249 | 399 | 699 |
   | 8-10 | 349 | 549 | 949 |
   | Included each month | - | 300 chats | 300 chats + 100 voice minutes |

   Extra use: AED 0.25 a chat, AED 1.00 a voice minute, taken from credits. Credit packs AED 100, 250, 500.
4. When credits run out (and nothing included is left), the AI pauses; tickets keep working.
5. Report exports: Standard and Premium. More than 10 staff: the owner adds a custom band (bands are
   already editable on `/platform/plans`).

## Non-goals
- Real payment gateway (the simulated one stays). Invite links for other staff (only the first admin).
- Annual pricing, VAT on invoices, per-company custom prices beyond the existing voice rate.

## Approaches (sign-in link)
- **Chosen:** Supabase admin `generateLink({ type: 'recovery' })` gives a hashed token; we build our own
  link `APP_BASE_URL/auth/confirm?token_hash=…&type=recovery` (the route already handles it and sends the
  person to `/account/password`, where `must_change_password` is cleared) and send the email ourselves
  through the existing SMTP channel (Brevo), so the wording and the copy are ours and one link serves both.
- Supabase `inviteUserByEmail`: Supabase sends its own email and we cannot show the same link to copy.
- Our own invite table and token: more code and a second token system next to Supabase's.

Link lifetime: `otp_expiry` 86400 s (24 h, the Supabase maximum) in `supabase/config.jsonc`; the cloud
project must be set the same (DEPLOYMENT.md). A new link replaces the old one. An expired link lands on
the forgot-password page, which already lets the admin ask for a fresh link.

## Approaches (metering chats)
- **Chosen:** a new tenant table `chat_sessions` (one row per conversation: business, ticket, language,
  included or charged, cost, ledger id). A conversation is counted when the customer sends its first
  message (one user message in the request). Chat turns stay rate limited per ticket.
- Reuse `call_sessions` with channel `chat`: every voice screen and report would need a filter.
- Count only in the ledger: included chats leave no row, so the allowance could not be counted.

## Design
- `plans`: `features.chat` (new flag), `included_chats`, `included_voice_minutes`, `chat_price_minor`.
  Migration: `starter` → key `basic`, `voice` → key `premium`, new `standard`; existing bands are rewritten
  in place to 1-3 / 4-7 / 8-10 with the new prices (subscriptions keep pointing at them); Standard gets
  three new bands. Voice rate default becomes 100 fils a minute (existing subscriptions updated).
- Usage in the current period (`subscriptions.current_period_start..end`): chats = rows in
  `chat_sessions`; voice minutes = started minutes of ended calls. Included first, then credits
  (prepaid: from the wallet; usage mode: recorded for the invoice, as voice is today).
- Entitlements gain `usage` (chats and minutes used / included) and `chatBlocked`; `voiceBlocked` no
  longer blocks while included minutes remain.
- Assistant: the chat needs `features.chat`; the call needs `features.voice`. The tracking page shows
  each link on its own.
- Screens: billing page shows plan, what is included and used this month, credit balance and the three
  pack buttons (wallet is called "AI credits"); platform plans page edits the new fields; new-company
  plan select lists the three plans.

## Left to the builder
Exact wording, layout of the usage bars, test names, and how seed companies map to the new plans.
