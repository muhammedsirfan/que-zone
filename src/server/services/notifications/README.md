# notifications

**Purpose:** messages to customers (spec §6.8, §9; PLAN Q89–Q90). Behind `NotificationChannel`:
`EmailChannel` (SMTP through nodemailer), `LogChannel` (no SMTP set: records only), `SmsChannel` and
`WhatsAppChannel` (not connected; they report `failed`).

**Public functions** (`index.ts`)

- `handleEvent(event)`: called by the event dispatcher for `ticket.created` and `ticket.stage_changed`.
  Sends at most one email: created, estimate ready (step `approval`), ready to collect (step `handover`),
  or a plain step change (not for closing steps). Skips when the business switched that email off
  (`settings.notifications`), when the customer has no email, or when this event was already handled.
  Errors are logged and swallowed (Q90).
- `sendTrackingLink(actor, ticketId)`: staff email the customer link now (`ticket.update`).
- `renderEmail(input)`: subject, text and HTML. The input has no field for internal notes. The HTML uses the
  shared Cue Zone frame in `email-layout.ts` (Q144), also used by the welcome email.
- `notify(...)`: the older provider-based log call, kept for the existing tests.

**SMTP:** `SMTP_HOST` (empty = log only), `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`. Locally
`pnpm db:env` points them at Mailpit (http://127.0.0.1:54324).

**Tables owned:** `notification_log` (never holds an address; `event_id` stops a repeat).
**Privileged:** reads and writes through `withSystem` (a notification has no signed-in user).
