# M18: Tracking and email

Design: `docs/superpowers/specs/2026-12-09-commercial-platform-design.md` §5.2, §6.3, §9. Branch `m14-commercial`.

## Decisions (new, to PLAN §16 as Q87+)
- Q87 The customer approves through the engine as actor kind `customer` (`ActorContext.kind`), run in one
  privileged transaction that `withActor` joins (`withCustomerScope`). Its permissions are only
  `ticket.read`, `ticket.transition`, `approval.record`; its role key is `customer`, added to the two
  Approval transitions (migration + defaults).
- Q88 `/t/{token}` takes only the tracking token. The scan token no longer opens it.
- Q89 Notification switches live in `settings.notifications` (all four on by default). Emails go only to a
  customer who has an email address.
- Q90 Email sending is best effort inside the event dispatcher: a failure is logged in `notification_log`
  (status `failed`) and does not retry. Locally the Supabase mail catcher (Mailpit) receives everything.
- Q91 Password reset uses Supabase Auth's own email (local: Mailpit). "Invite" = the new user gets the
  temporary password as today, plus a "Send a reset link" button on the users page.

## Steps
1. Schema: `actor_type` + `customer`; `tickets.tracking_version`, `tracking_revoked_at`; `approvals.channel`;
   `callback_requests` (RLS, composite FK, fillTables, cross-tenant test); `notification_log.ticket_id`.
2. Tokens: `track:` HMAC domain in `qr/token.ts` (cannot stand in for scan); `qr.getTrackingUrl`,
   `regenerateTracking`, `revokeTracking`; `resolveToken` becomes tracking-only.
3. `services/tracking`: `getView(token)` (one whitelisted DTO: timeline of public stage labels, public notes,
   current estimate lines and total), `decide(token, ...)`, `requestCallback(token, ...)`. Rate limited.
4. `/t/{token}` page: timeline, notes, estimate with Approve/Decline (name, confirm), callback form.
5. Ticket page: tracking link panel (copy, revoke, regenerate). Receipt gets the "Track your repair" QR (Q68).
6. Notifications: `NotificationChannel` (`EmailChannel` via nodemailer, `LogChannel`, SMS/WhatsApp stubs),
   branded templates, subscribers for the four events, `notification_log`; admin switches.
7. Mailpit: enable `local_smtp` port; env `SMTP_*`; `.env.example`.
8. Password reset: "Forgot password" on login, `/auth/confirm`, `/reset-password`.
9. Tests: token cross-use, tracking DTO has no internal note text, decide (stale, wrong step), callback,
   subscriber log and switch off, template has no internal notes, cross-tenant for `callback_requests`.
