# Deferred work

What was left out on purpose, and what is already in the code to make each one easier. The reasons are in the
commercial platform design (`docs/superpowers/specs/2026-12-09-commercial-platform-design.md` §14) and in
`docs/PLAN.md` §16.

## Left out on purpose, with the hook built

| Deferred | Already built |
|---|---|
| Phone calls with an AI agent (a phone number; LiveKit Agents, Vapi or Retell) | The web call runs on Gemini Live (M32) behind `VoiceProvider`; agent API under `/api/v1/agent/*` with hashed API keys; verified lookup (phone must match); notes and callbacks from the agent; `call_sessions` with per-minute metering into the voice wallet. Costs: spec `2026-12-10-customer-assistant-design.md` §2 |
| Provider webhooks for call events | Calls are started and ended through the agent API; `recordProviderCall` takes a finished call (Q115) |
| WhatsApp and SMS | `NotificationChannel` interface with SMS and WhatsApp stubs; per-channel `notification_log`; event subscribers; customer language and consent fields |
| Label printer hardware (Zebra ZPL, ESC/POS) | `PrinterAdapter` interface; layouts in millimetres; exact-size PDF from the server |
| A payment gateway (Stripe, Telr, Network International) | `PaymentProvider` interface (simulated); ledger, invoices, top-ups |
| Offline work with sync | Idempotency keys, a `version` on every ticket, append-only records (PLAN §14 outbox design) |
| Custom subdomains per company | `slug` and the branded sign-in `/w/{slug}`; `src/proxy.ts` is the place to map a host to a business (not built) |
| A sending domain of our own | Brevo SMTP works (`pnpm mail:test`); the sender is still a Gmail address, which Brevo may rewrite and Gmail may file as spam. Verify a domain in Brevo (DKIM, SPF, DMARC) and set `SMTP_FROM` to it before going live (Q132) |

## Not built yet (known gaps)

| Gap | Note |
|---|---|
| Edit custom field values after intake | Q57 |
| Edit item details after the Repair step, remove a photo | Item edits stop at Repair by design (Q61); photo removal was never built |
| Reactivate a switched-off user from a screen | SRS AD-03 |
| A `handover.check` permission | Ticking handover items uses `handover.record` |
| Arabic right-to-left layout | SRS PWA-06 |
| Staff push notifications | SRS NO-02 |
| Prompt to update the installed app | SRS PWA-07 |

## Test coverage notes

- The golden path of the demo (two items, label PDF, customer approval on the tracking page, handover by
  scanning, close) has a browser test: `tests/e2e/golden-path.spec.ts`.
- The plan limit (`QZ_PLAN_LIMIT`) and the platform owner's privacy (no customer name, phone or problem text in
  the overview or company page) are tested at integration level in `tests/integration/billing.int.test.ts`,
  not in the browser.

## Not verified by hand yet

- Printing on a real label printer, and the QR logo on printed labels.
- The camera scan path with a real camera (headless browser only); drag on the board with a real mouse.
- Clicking a password-reset email through to a new password.
- The web voice call with a real microphone and speaker (tested in headless Chrome with a fake microphone: it goes live, greets in English and Arabic, ends and is charged); barge-in by talking over the assistant.
- Lighthouse score (Q50); installing in Chrome by hand.
- `docs/DEPLOYMENT.md` against a cloud project, the BYPASSRLS check there, and a CI run (nothing is pushed).

## Before going live

- Q43: phone numbers in search addresses and hosting logs.
- Q44: the host must set `x-forwarded-for`.
- `APP_BASE_URL` must be final before labels are printed.
- Real prices on the Plans screen (seeded prices are placeholders).
- Turn on billing for the Gemini API key: on the free tier Google may use the conversations to improve its products (Q133).
