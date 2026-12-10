# QUE ZONE commercial platform: plan (M14 to M23)

Status: **APPROVED by the user 2026-12-09** ("do the recommended": all three defaults in the reply were accepted, including the six dependencies in §16). This document is binding for M14 to M23 (PLAN §15 points here); where it conflicts with `docs/PLAN.md`, this document wins. §15 here = PLAN Q61 to Q71.

Audience: the user (product owner), and the engineer who builds M14 to M23.

---

## 1. Summary

The brief asks for a client-ready, white-label, multi-tenant service-centre platform with plans and billing, a voice-ready module and reporting, demoable to a company owner.

**About 60% of it already exists** (M1 to M13): strict tenant isolation enforced by the database, roles and permissions, the seven-step workflow with hold and cancel, stage records, notes, history, audit, QR tags, label sizes, a branded status page, search, dashboard, platform owner portal, business templates and custom fields. The code is sound and well tested (104 unit, 253 integration, 82 browser tests at M11). **Nothing gets rewritten.** This plan extends it in ten milestones, ordered along the demo script so the app stays demoable after each one.

**Honest timing.** The full brief, at the quality bar this repo already holds, is several days of focused work, not one evening. I will build in the order of §10 and run the milestones back to back. If time runs out before the demo, everything up to and including the last finished milestone works and is seeded; anything after it goes on the deferred list. Polish items (command bar, onboarding wizard, PDF export of reports) are deliberately last.

---

## 2. Audit of the current prototype

### 2.1 Stack (keep it)
Next.js 16 App Router, TypeScript strict, Tailwind 4 + shadcn/ui, Supabase (Postgres, Auth, Storage), Drizzle ORM, Zod, Vitest, Playwright, pnpm.

**Recommendation: keep it for the real product.**
- Tenant isolation is enforced twice: every service filters by business, and Postgres row-level security blocks cross-tenant reads even if application code is wrong (D4). Few stacks give that for free; rebuilding it elsewhere would cost weeks and lose 250+ integration tests.
- Every service takes an actor (D3: user, system or agent), so the voice agent, the agent API and future WhatsApp bots plug in as new actor kinds, not rewrites.
- The event outbox (D13) is the right base for email, WhatsApp and SMS, and the idempotency keys and `version` columns are the base for offline sync.
- Drizzle on plain Postgres keeps the data portable: we are not locked into Supabase.

**Hosting for production (decide later, not needed for the demo):** the free tiers are not for commercial use (PLAN R2, R3). Use Supabase Pro plus Vercel Pro, or, if a client requires data to stay in the UAE, self-hosted Postgres and a Node container in a UAE cloud region. Both work with no code change.

### 2.2 What exists and works
Tenancy and RLS on every table; roles admin, manager, reception, technician with per-business permission copies; `can()` with `all` and `assigned` scopes; workflow engine (data-driven transitions, guards, hold with reasons including `waiting_parts`, cancel, reopen, history); stage records (inspection, estimate as one amount, approval, repair, testing, handover); internal and public notes; photos (private storage, signed URLs); audit log; signed revocable QR tag; label sizes per service type; browser label print; branded customer status page (opened by the QR); search, filters, dashboard; platform owner portal (create a business and its first admin; cannot see tickets); business templates, custom fields, own words, step names; rate limiting; CSP and security headers; installable PWA shell; `NotificationProvider` and `LabelRenderer` interfaces (stubs only).

### 2.3 Gaps against the brief
| Area | Gap |
|---|---|
| Tickets | One item per ticket only; no accessories list; no signature; estimate is one amount (no lines, no tax); no Kanban board; no receipts or handover note |
| QR | The QR currently opens the **customer** page. The brief makes the QR staff-only and gives customers a separate tracking link. No camera scan screen; no USB-scanner support; no handover-by-scan |
| Labels | Fixed fields only. No designer, logo, border, layout, live preview or exact-mm PDF; no batch per item; no printer interface |
| Tracking page | No customer-visible notes, no timeline, no online estimate approval |
| Email | Nothing is sent. No SMTP, no password reset, no invites |
| White-label | Logo is a URL, not an upload; no favicon; no branded login per company; no dark mode toggle; emails and receipts do not exist yet |
| Plans and billing | Nothing (it was out of scope in SRS §1.3) |
| Reports | Dashboard counts only; no turnaround, revenue, trends, exports |
| Super Admin | Create and list only. No plans, usage, warnings, MRR, suspend |
| Voice readiness | Designs only (PLAN §14). No settings page, API keys, agent API, call log, metering or simulator |
| UX | No command bar, no onboarding wizard, no audit log screen |

### 2.4 Known issues carried in
Item details and custom field values cannot be edited after intake (Q57); photos cannot be removed. Both are fixed in M15 as part of the multi-item rework (items become editable until Repair starts).

### 2.5 Housekeeping before M14
- 13 modified UI files sit uncommitted on `m13-platform-admin` (dashboard, sidebar, step colours). Default: run typecheck and lint, then commit them on their own as `fix(m13): …`, then branch `m14-commercial` from there.
- `docs/superpowers/specs/2026-12-09-voice-agent-demo-design.md` (ElevenLabs) conflicts with "no real voice provider now". It is **parked**; its approach becomes the first adapter behind the provider interface in §6.8.
- `docs/SRS.md` (untracked) is updated at the end (M23) to match.

---

## 3. Decisions this brief changes

CLAUDE.md forbids reopening PLAN §2 without the user's say-so. **Approving this plan approves these changes.**

| Old | Change | Why |
|---|---|---|
| D16, D17, §11, Q13: the QR opens the customer status page | The QR is **staff-only**: it encodes `/s/{token}`, which needs a staff sign-in and opens the ticket. Customers get a separate **tracking link** `/t/{token}` (same signed-token code, a different purpose key, its own version so it can be revoked separately). The tracking page now shows customer-visible notes, a timeline and the estimate | Brief: "QR is for staff only… Customers use the tracking link" |
| D17: the status page never reads notes or stage records | The tracking DTO may read **public notes** (`is_internal = false`) and the **current estimate lines**. Still one whitelisted DTO; a test asserts internal note text never appears | Brief: customer-visible notes and online approval |
| D6 allow-list: `businesses`, `permissions`, `rate_limit_buckets` | Adds `plans`, `plan_bands` (global catalog, written only by the platform owner) | Plans are platform data, not tenant data |
| D4 `withSystem` allow-list | Adds `services/billing`, `services/platform` (aggregates only), `services/tracking` (customer approval), `services/agentapi` (key lookup) and `services/notifications` (recipient lookup) | Each is a non-user actor. The architecture test lists them |
| D21, Q20, Q26, Q58: no email | SMTP email: staff invites, password reset, and four customer notifications. Behind a channel interface | Brief |
| Q16: handover needs a name and time only | Handover also needs **every item ticked** on a checklist (by scan or by hand) before the ticket closes | Brief |
| Q59: the platform owner can only create businesses | The platform owner also manages plans, bands, subscriptions, trials, suspend and reactivate, wallet top-ups, and sees aggregate usage. Still never customers, tickets or notes | Brief |
| Q22: label sizes | Templates gain a layout (logo, border, QR position, fields, margins, bleed). Defaults per demo company: laptops 50×50 mm, cars 100×75 mm, mobile 40×30 mm | Brief |
| SRS §1.3: billing out of scope | Subscription billing and voice credits are in scope (simulated payments only) | Brief |

---

## 4. Requirement map

**B** = built, **E** = extend, **N** = new. Milestone in brackets.

| Brief item | Status |
|---|---|
| Strict tenant isolation, RLS, server-side checks | B (each new table gets RLS, grants and a cross-tenant test) |
| Super Admin, Company Admin, Manager, Reception, Technician | B; Super Admin powers E (M19) |
| Customer via secure link, no login | E (M18) |
| Role checks on every route and API; audit log | B; audit screen N (M22) |
| Super Admin sees aggregates only | E with a privacy test (M19) |
| Workflow Intake → … → Handover, Cancelled, On hold | B |
| Awaiting parts | B as hold reason `waiting_parts`; shown as its own badge and filter (M17) |
| Intake: customer, items, accessories, condition, photos, problem, notes, signature | E (M15) |
| Multiple items per ticket | N (M15) |
| Timeline with who and when | B; customer-facing version N (M18) |
| Internal and customer-visible notes | B; shown on tracking page (M18) |
| Estimate lines, parts, labour, tax, total; record approval | E (M17) |
| Assignment, priority, due date, search, filters, list | B |
| Kanban board | N (M17) |
| Handover by scan, checklist per item, close; receipt and handover note | N (M17) |
| Tracking page: status, notes, approval, white-labelled | E (M18) |
| Email notifications, channel abstraction | N (M18) |
| One QR per ticket on every item; staff-only | E (M16) |
| Label designer, presets, custom mm, logo, fields, border, layout, preview, default | E (M16) |
| PDF at exact size, batch, browser print, printer adapter | N (M16) |
| Phone camera and USB scanner | N (M16) |
| White-label: logo, colours, name, favicon, contact, receipts, labels, tracking, emails, slug | E (M14, M16, M18) |
| Plans, bands, prices as data; feature flags; staff limits; trial, change, suspend | N (M19) |
| Voice wallet, top-ups, per-minute rate, ledger, low balance, auto-block; payment interface | N (M19) |
| Company reports and exports | N (M21) |
| Super Admin dashboard, MRR, growth, warnings | N (M19, M21) |
| Voice settings, agent API, API keys, call log, metering, simulator, provider adapter, web-call placeholder | N (M20) |
| Light and dark mode, responsive, command bar, skeletons, toasts, confirm dialogs | toasts and responsive B; rest N (M14, M22) |
| Onboarding, login, password reset, settings | login and settings B; rest N (M18, M22) |
| Tests, seed, README, demo script, deferred list | E (every milestone, M23) |

---

## 5. Architecture

Unchanged shape: one Next.js app; business logic only in `src/server/services/<module>/`; UI and routes call `index.ts`; every service takes `ActorContext` first; DB work through `withActor()` (RLS on).

### 5.1 New and extended modules
| Module | Owns | Notes |
|---|---|---|
| `tickets` (E) | `ticket_items` | intake with items; item edits until Repair |
| `records` (E) | `estimate_lines`, `handover_item_checks` | estimate totals and tax; handover checklist |
| `labels` (E) | `label_presets.layout` | layout model, `PdfLabelRenderer`, `PrinterAdapter` |
| `qr` (E) | | purposes `scan` and `track`; `resolveScan(actor, token)` |
| `tracking` (N) | | tracking DTO, customer approval (system actor `customer`) |
| `notifications` (E) | `notification_log` | `NotificationChannel` interface; `EmailChannel` (SMTP), `LogChannel`; `SmsChannel`, `WhatsAppChannel` stubs; branded templates; event subscribers |
| `billing` (N) | `subscriptions`, `subscription_events`, `voice_wallets`, `wallet_ledger`, `invoices` | plan resolution, limits, feature flags, ledger, warnings; `PaymentProvider` interface |
| `platform` (N, split from `tenancy/platform.service.ts`) | `plans`, `plan_bands` | aggregates through SECURITY DEFINER SQL functions that return counts and sums only |
| `voice` (N) | `call_sessions`, `callback_requests`, `agent_api_keys` | settings, metering into billing, simulator, `VoiceProvider` interface |
| `reports` (N) | (read only) | aggregate queries, CSV and PDF export |
| `branding` (inside `tenancy`, E) | `brand-assets` bucket | logo upload, favicon, theme tokens |

### 5.2 Request paths
- Staff pages and server actions: session → `ActorContext` (user) → services.
- Scan `/s/{token}`: session required; the token is verified, then the ticket is read **through RLS**, so a staff member scanning another company's sticker sees "not found".
- Tracking `/t/{token}`: no session; `tracking.getView(token)` reads through `withSystem` into one whitelisted DTO; approval writes through the engine as actor kind `customer`.
- Agent API `/api/v1/agent/*`: `Authorization: Bearer qz_…` → key hash lookup → `ActorContext` kind `agent` with the `voice_agent` role's permissions → rate limit → services → audit row.
- Platform `/platform/*`: platform owner session → `PlatformContext` → `platform` and `billing` services.

### 5.3 Suspension and plan gates
One function `billing.getEntitlements(businessId)` returns `{ status, features: { voice, reportsExport }, staffLimit, voiceBlocked, warnings[] }`. The staff layout calls it once per request: a suspended business sees a "workspace suspended" page; the voice menu shows locked on Starter. The agent API refuses when `voice` is off or `voiceBlocked`. Tracking links keep working for a suspended business (customers are not punished): assumption Q63.

---

## 6. Data model changes

All tenant tables: `business_id`, RLS + FORCE, revoke then exact grants, composite FKs `(parent_id, business_id)`, a `fillTables` row and a cross-tenant test.

### 6.1 Items, signatures
- `ticket_items`: `id, business_id, ticket_id, position, item_type, brand, model, identifier (serial/plate/IMEI), accessories text[], condition_notes, problem, created_at, updated_at, created_by`. Editable until the ticket reaches Repair (Q61).
- Migration backfills one item per existing ticket from `tickets.item_*`. Those columns stay, mirror item 1, and are marked deprecated, so search, labels and existing tests keep working while screens move to items.
- `photo_kind` gains `signature`. The intake signature is a PNG in the existing private bucket.

### 6.2 Estimates, approvals, handover
- `estimate_lines` (append-only, belongs to one estimate version): `kind (part|labour|other), description, quantity numeric(10,2), unit_price_minor bigint, position`.
- `estimates` gains `subtotal_minor, tax_rate_bp int (500 = 5%), tax_minor`. `amount_minor` stays the **total**, so existing guards and screens keep working. Default VAT 5%, set per business in settings.
- `approvals` gains `channel (in_person|phone|tracking_link|voice_agent)`.
- `actor_type` gains `customer` and `platform`.
- `handover_item_checks` (append-only): `ticket_id, item_id, method (scan|manual), checked_by, checked_at`. New close guard `all_items_checked`: every item has a check since the ticket last entered Handover.

### 6.3 QR and tracking
- `tickets` gains `tracking_version int default 1`, `tracking_revoked_at`. The scan token keeps today's format (existing token tests still hold); the tracking token uses a separate HMAC domain (`track:` prefix), so one can never be used as the other.

### 6.4 Labels
- `label_presets` gains `layout jsonb` (Zod `LabelLayoutSchema`): `qrPosition (left|top|right)`, `showLogo`, `showBusinessName`, `fields[]` (adds `item_index`, `technician_name`, `customer_name`), `border (none|thin|thick)`, `marginMm`, `bleedMm`, `fontScale`, `align`.

### 6.5 Plans and billing
Global (D6 allow-list, read-only to signed-in users, written only by the platform service):
- `plans`: `id, key (starter|voice), name, description, features jsonb {voice, reportsExport}, voice_billing_modes text[], position, is_active`.
- `plan_bands`: `id, plan_id, min_staff, max_staff, monthly_price_minor, currency (AED), is_active`. Inclusive ranges; bands of one plan may not overlap (checked in the service and by test).

Per business (tenant tables; read by the business's admin with `billing.read`; written only through `services/billing`):
- `subscriptions`: one per business. `plan_id, band_id, status (trialing|active|past_due|suspended|cancelled), trial_ends_at, current_period_start, current_period_end, voice_billing_mode (prepaid|usage), voice_rate_minor_per_min, low_balance_threshold_minor, auto_block, usage_cap_minor null`.
- `subscription_events` (append-only): `type (created|trial_started|plan_changed|band_changed|suspended|reactivated|cancelled), from/to plan and band, monthly_price_minor, actor, occurred_at`. MRR history and growth come from here.
- `voice_wallets`: `business_id pk, balance_minor, updated_at`. Changed only in the same transaction as a ledger row, under a row lock.
- `wallet_ledger` (append-only): `kind (topup|call_charge|adjustment|refund), amount_minor (signed), balance_after_minor, call_session_id null, payment_ref null, note, actor, created_at`.
- `invoices`: `period_start, period_end, subscription_minor, voice_usage_minor, total_minor, status (open|paid|overdue), due_at, paid_at`. Generated by a "run billing" action (simulated); drives the "payment due" warning.

### 6.6 Voice
- `agent_api_keys`: `name, key_prefix, key_hash (sha256), created_by, last_used_at, revoked_at`. The full key is shown once.
- `call_sessions`: `provider, external_id, channel (phone|web), language (en|ar|hi), caller_last4, customer_id null, ticket_id null, verified bool, started_at, ended_at, duration_seconds, outcome (status_given|note_added|callback_requested|not_verified|handed_to_staff|failed), summary, cost_minor, ledger_id null`. No raw phone stored.
- `callback_requests`: `ticket_id, customer_id, source (voice|tracking), preferred_time text, note, status (open|done), done_by, done_at`.
- Voice settings live in `businesses.settings.voice` (Zod): `enabled, languages[], greeting {en, ar, hi}, hours [{day, open, close}]`.

### 6.7 Branding
`BrandingSchema` gains `logoPath`, `faviconPath`, `accentColor`; logo upload goes to a new **public** bucket `brand-assets/{business_id}/…` (PNG or JPEG, at most 1 MB, type checked on the server; SVG refused because PDFs and emails cannot use it safely). Companies get a branded sign-in at `/w/{slug}`.

### 6.8 Interfaces built but not connected
```ts
interface NotificationChannel { key: 'email'|'sms'|'whatsapp'; send(msg): Promise<SendResult> }
interface PaymentProvider { key: string; createTopUp(input): Promise<{ status: 'paid'|'pending'|'failed'; ref: string }> }
interface PrinterAdapter { key: string; print(job: LabelJob): Promise<PrintResult> }   // only BrowserPdfAdapter
interface VoiceProvider { key: string; createWebSession(input): Promise<{ url: string }>; parseWebhook(req): Promise<CallEvent> }
```
Built implementations: `EmailChannel` (SMTP), `LogChannel`, `ManualPaymentProvider` and `SimulatedGatewayProvider`, `BrowserPdfAdapter`, `SimulatorVoiceProvider`.

---

## 7. Roles and permissions

New permission keys (all scope `all` unless stated):

| Key | Admin | Manager | Reception | Technician | voice_agent |
|---|---|---|---|---|---|
| `billing.read` (plan, usage, wallet) | ✓ | | | | |
| `billing.topup` | ✓ | | | | |
| `report.read` | ✓ | ✓ | | | |
| `report.export` | ✓ | ✓ | | | |
| `voice.manage` (settings, keys, simulator) | ✓ | | | | |
| `voice.read` (call log) | ✓ | ✓ | | | |
| `callback.manage` | ✓ | ✓ | ✓ | | |
| `agent.lookup` (verified status lookup) | | | | | ✓ |
| `agent.note` (add AI note or callback) | | | | | ✓ |
| `handover.check` (tick items) | ✓ | ✓ | ✓ | | |

`voice_agent` is a system role added to every business; it has no membership and does not count as staff. The platform owner is outside the tenant permission system (`PlatformContext`), as today.

Staff limit: count of **active memberships**. Creating or reactivating a user beyond `band.max_staff` fails with `QZ_PLAN_LIMIT` and the screen shows an upgrade prompt. A platform downgrade below the current staff count is allowed but flags "over limit" (no automatic deactivation): Q64.

---

## 8. Screens

Staff app (brand colour, light and dark):
- **Sign-in** `/login` and branded `/w/{slug}`; **forgot / reset password**; **accept invite** (set password).
- **Welcome wizard** `/welcome` (first admin sign-in): business details → logo → colours (live preview of app, label, tracking page) → label size → invite staff → create first ticket. Skippable, resumable.
- **Home / dashboard**: needs-doing-now, counts, callbacks waiting, voice balance warning.
- **Tickets**: list and **board** toggle; filters (step, technician, priority, overdue, on hold, awaiting parts, service type); saved in the URL.
- **New ticket** (fast intake): phone first (finds the customer), items as repeatable rows with Tab/Enter flow and "add another item", accessories chips, condition, photos, problem, intake note, optional signature, priority, due date, technician. Saves, then offers "Print labels" and "Print receipt".
- **Ticket page**: step track and next-step box (existing), items with per-item status, estimate builder (lines, tax, total), timeline (staff), notes (internal and customer-visible), photos, callback requests, tracking link (copy, email, revoke), tag (print labels, regenerate).
- **Handover**: checklist per item; the scan box ticks items; wrong ticket warns in red; "Close" enabled when every item is ticked; then print handover note.
- **Scan** `/scan`: camera view plus a focused input for USB scanners. A global listener also catches a scanner burst on any staff page.
- **Print**: labels (preview and PDF, one page per item, "Item 2 of 3"), intake receipt and handover note (A4 and 80 mm thermal print layouts).
- **Customers** (existing), with ticket history.
- **Reports** `/reports`: date range; tickets by step, turnaround, revenue, technician workload, overdue, intake vs handover trend, repeat-customer rate, voice minutes, calls, balance and cost; export CSV and PDF.
- **Voice** `/voice`: locked card with upgrade prompt on Starter; otherwise settings (on/off, languages, greeting per language, hours), API keys (create, show once, revoke), call log, callback queue, **Simulate call**, web-call placeholder link.
- **Billing** `/admin/billing`: plan, band, staff used vs limit, trial end, invoices, wallet balance, ledger, top-up (simulated gateway).
- **Admin**: settings and branding (logo upload, colours, favicon, contact, slug), users (invite by email), service types, steps, fields, **label designer** (list, edit with live preview, set default, per service type), **audit log**.
- **Command bar** (Ctrl/⌘ K) everywhere: ticket number, phone or name; go to page; new ticket; scan.

Customer:
- **Tracking page** `/t/{token}`: company logo, colours and contact; ticket number; items; current step in plain words; timeline of customer-facing steps; customer-visible notes; estimate lines and total with **Approve / Decline** (name required, confirm dialog); request a callback; web-call placeholder (shown only when voice is on).

Super Admin `/platform`:
- **Overview**: MRR, active companies, trials, growth chart (new companies and MRR by month), warnings list.
- **Companies**: plan, band, status, staff vs limit, tickets this month and open, voice minutes this month, wallet balance, last activity, warnings (low balance, over limit, inactive 14 days, payment due, trial ending).
- **Company detail**: the same aggregates over time, subscription controls (change plan or band, extend trial, suspend, reactivate, voice billing mode, rate, threshold, auto-block), wallet top-up and ledger, invoices. No customers, tickets or notes anywhere.
- **Plans**: edit plans, features, bands and prices.
- **New company**: existing flow plus plan, band and trial length; emails the admin an invite when SMTP is set, else shows the temporary password once (today's behaviour).

---

## 9. Key flows

**Intake.** Reception types the phone → existing customer found (or new) → items → save. One transaction creates the ticket, its items, the first history row and the event. Subscribers then email the customer "ticket created" with the tracking link.

**Labels.** "Print labels" renders one PDF page per item at the template's exact size (pdf-lib; 1 mm = 2.8346 pt; the QR drawn as vector squares from the `qrcode` matrix, so it stays sharp at any size), plus optional bleed. Every page carries the same scan QR and "Item n of N · Dell XPS 13". The browser print flow stays for quick prints; it is not guaranteed to the millimetre because browsers may rescale, which the screen says.

**Scan.** Camera: `BarcodeDetector` where the browser has it, else the `jsQR` decoder on video frames. USB scanner: it types the URL and Enter; a listener spots a fast burst of keys ending in Enter that matches `/s/`. Both resolve the token, then the ticket through RLS.

**Estimate and approval.** Technician builds lines; tax and total are computed on the server. Reception records approval in person or by phone, **or** the customer approves on the tracking page: `tracking.decide(token, { estimateId, decision, name })` checks the token, that this estimate is still the current one and the ticket is at Approval, then calls the engine with actor kind `customer` (role key `customer`, which the Approval transitions list in `allowed_role_keys`). Rate-limited, audited, and a stale estimate is refused.

**Handover.** Ticket reaches Handover → "ready for pickup" email. At the desk: scan each sticker → the item checklist ticks (or tick by hand) → record who collected → close (guards: handover recorded and all items checked) → print handover note.

**Notifications.** Events `ticket.created`, `ticket.stage_changed`, `estimate.ready` (ticket enters Approval), `ticket.ready_for_pickup` → subscriber → per-business on/off settings → channel (email now) → branded template (logo, colour, contact, tracking link; never internal notes) → `notification_log`. SMTP is Gmail (app password) via env; locally the Supabase stack's mail catcher (Mailpit) receives everything, so the demo shows real emails with no account.

**Billing.** Subscription price = the band's monthly price. Voice, prepaid: each call charges `ceil(seconds/60) × rate` to the wallet in one transaction (ledger row + balance); balance under threshold → warning; at or below zero with auto-block → voice blocked until a top-up. Voice, usage-based: charges accrue to the open invoice; optional cap blocks. Top-up goes through `PaymentProvider` (simulated: succeeds instantly and writes a ledger row).

**Agent API** (`/api/v1/agent`, JSON, `{ ok, data }`):
- `POST /lookup` `{ ticketNumber, callerPhone }` → only when the phone matches the ticket's customer: the tracking DTO (customer-facing step, public notes, expected date). Otherwise `not_verified`, with no detail of which part failed.
- `POST /tickets/{number}/notes` `{ body }` → AI note, internal until staff publish it (PLAN §14).
- `POST /tickets/{number}/callbacks` `{ preferredTime, note }`.
- `POST /calls` and `PATCH /calls/{id}` → session start and end; end triggers metering.
Every call: key check, plan and block check, rate limit per key, audit row with the key's id (no raw phone).

**Simulate call.** A form (language, duration, verified or not, outcome, optional ticket) runs the same metering path as a real provider webhook, so balances, warnings and blocks change live.

---

## 10. Milestones (run back to back; each ends demoable)

Each milestone ends with: typecheck, lint, `pnpm test`, the new integration tests for that milestone, a manual check of its screens in the browser, then a commit `feat(mN): …`. The full suite (`pnpm check` + all browser tests) runs in M23, where I fix whatever broke. That follows your "basic test each phase, full test at the end".

| # | Milestone | Contents |
|---|---|---|
| M14 | Branding, theme, demo companies | commit pending work; branch; logo upload and favicon; light/dark toggle and token pass; branded `/w/{slug}` login; seed **Falcon Auto Service** (cars, 100×75 mm) and **PhoneDoc Mobile Repair** (mobile, 40×30 mm) next to **Gulf Laptop Care** (50×50 mm), staff of every role, 30+ tickets each across every step, history spread over 6 months |
| M15 | Multi-item intake | `ticket_items`, backfill, fast intake form, accessories, signature, item edit until Repair, search by serial |
| M16 | Labels and scanning | QR staff-only `/s/`, label designer with live preview, layouts, PDF at exact size, batch per item, `PrinterAdapter`, `/scan` camera and USB scanner, global scanner listener |
| M17 | Board, estimates, handover | Kanban board (drag to a step when no record is needed, else opens the next-step box), awaiting-parts badge and filter, estimate lines and VAT, handover checklist by scan, intake receipt and handover note |
| M18 | Tracking and email | tracking token and page (timeline, public notes, approve/decline, callback request), notification channels, SMTP and Mailpit, four customer emails, staff invites, password reset |
| M19 | Business types and labels (added 2026-12-10, see §17) | Super Admin manages business types and their fields; a company gets its fields from its type and adds its own; no service-type choice at intake; label size, copies and preset chosen at print time; QR branding options |
| M20 | Plans, billing, Super Admin | plans and bands editor, subscriptions, trials, suspend/reactivate, staff limits with upgrade prompt, feature flags, wallet, ledger, top-ups, invoices, warnings, platform overview, companies, company detail, privacy test |
| M21 | Voice readiness | voice settings (locked on Starter), API keys, agent API, call log, callbacks queue, metering into billing, simulator, provider interface, web-call placeholder page |
| M22 | Reports | company reports, charts, CSV and PDF export; MRR and growth history on the platform overview |
| M23 | UX polish and onboarding | command bar, welcome wizard, skeletons, empty states, confirm dialogs, audit log screen, accessibility pass (axe), phone and tablet layout pass |
| M24 | Harden and hand over | full `pnpm check` and browser suite, fix failures, update broken tests (AT5 and QR tests change by design), README with feature map, `docs/DEMO-SCRIPT.md`, deferred list, PLAN, SRS and CLAUDE.md updated |

**Cut line if time runs short:** M14 to M21 carry the demo script. M22 can fall back to the existing dashboard. M23 is polish. (Numbers moved up by one on 2026-12-10; older text that says M19 to M23 for billing to hand-over means M20 to M24.)

---

## 11. Test strategy

**Unit** (no DB): band overlap and price lookup; estimate totals and VAT rounding; scan and track tokens cannot stand in for each other; ledger maths, low balance, auto-block, usage cap; label mm-to-point layout; scanner-burst detector; email templates never contain internal notes; entitlement rules.

**Integration** (local Supabase): cross-tenant test for every new table; multi-item ticket lifecycle with the `all_items_checked` guard; customer approval through a tracking token (stale estimate refused, wrong step refused); staff limit enforcement; billing ledger (top-up, charge, block at zero, two charges at once keep the balance right); agent API (wrong phone gives nothing, revoked key refused, rate limit, audit row, suspended or Starter refused); platform aggregates contain no customer name, phone or problem text; notification subscriber writes the log and skips businesses that switched it off.

**Architecture:** the `withSystem` allow-list (updated), engine-only columns, no `console.*`, no literal strings.

**Browser (Playwright):** one golden path following the demo script (create company → intake two items → label PDF → workflow → customer approves on the tracking page → handover by scan input → close); Super Admin privacy; plan limit prompt; then the existing 82 tests re-run and fixed in M23.

---

## 12. Demo data

| Company | Slug | Template | Plan | Label | Notes |
|---|---|---|---|---|---|
| Gulf Laptop Care | `laptops` | electronics | Voice AI, 4–6 staff, prepaid, healthy balance | 50×50 mm | exists; extended to items, estimates, calls |
| Falcon Auto Service | `autocare` | vehicles | Starter, 7–10 staff | 100×75 mm | voice locked; shows "over limit" after a downgrade |
| PhoneDoc Mobile Repair | `mobile` | electronics | Voice AI, 1–3 staff, prepaid | 40×30 mm | **low-balance warning** |
| Coolfix Appliances | `coolfix` | appliances | Starter trial ending in 3 days | default | few tickets; "inactive" and "payment due" warnings |

Each main company: admin, manager, reception and two technicians; 30+ tickets at every step, on hold, awaiting parts, overdue, failed test, declined estimate, cancelled, returning customers, multi-item tickets, public and internal notes; 6 months of history for trends; voice companies get 40–80 simulated calls in all three languages. The `demo` business used by browser tests is left alone. Credentials go in the README and `docs/DEMO.md`. Seeding runs through the real services; only the seed script backdates timestamps (it alone may skip the append-only triggers, inside its own transaction): Q62.

Prices are placeholders, editable on the Plans screen: Starter 100 / 125 / 150 AED, Voice AI 250 / 300 / 350 AED per month for 1–3 / 4–6 / 7–10 staff; voice 0.60 AED per minute.

---

## 13. Demo script (5 minutes, written in full in M23)

1. **Super Admin** (`super@platform.test`): overview (MRR, growth, warnings) → companies list → PhoneDoc's low-balance warning → company detail shows aggregates only.
2. **Onboarding:** create a company on Voice AI → sign in as its admin → welcome wizard: logo, colours (app re-themes live), label size, invite staff.
3. **Intake** at Gulf Laptop Care (reception): phone lookup → two items with accessories → signature → save → customer email arrives in Mailpit.
4. **QR label:** print labels → PDF at 50×50 mm, "Item 1 of 2", "Item 2 of 2"; show the designer switching to Falcon's 100×75 mm car label.
5. **Workflow:** technician scans the sticker (webcam or USB scanner) → inspection → estimate with parts, labour and 5% VAT → board view.
6. **Customer tracking:** open the emailed link → branded page, timeline, notes → approve the estimate.
7. **Repair → testing → handover:** scan both stickers into the checklist → close → print handover note.
8. **Reports:** turnaround, revenue, workload, trends → export CSV.
9. **Plans and billing:** Billing page; try to add a staff member over the limit → upgrade prompt; Super Admin changes the band.
10. **Voice-ready:** voice settings and languages; API key; simulate a 6-minute Arabic call → ledger charge and balance drop → PhoneDoc crosses into auto-block.

---

## 14. Deferred on purpose, with the hook already built

| Deferred | Hook built now |
|---|---|
| Real voice provider (Vapi, ElevenLabs, Retell) | `VoiceProvider` interface, agent API, API keys, `call_sessions`, metering, web-call placeholder page; the parked ElevenLabs design becomes the first adapter |
| WhatsApp and SMS | `NotificationChannel` interface, per-channel log, event subscribers, customer language |
| Label printer hardware (Zebra ZPL, ESC/POS) | `PrinterAdapter` interface; layouts in mm |
| Payment gateway (Stripe, Telr, Network International) | `PaymentProvider` interface, ledger and invoices |
| Offline mode and sync | idempotency keys, `version`, append-only records (PLAN §14 outbox design) |
| Custom subdomains | `slug`, `/w/{slug}`, a host-to-business hook point in `src/proxy.ts` |
| Production email provider (SES, Postmark) | SMTP config via env; swap is configuration |

---

## 15. Assumptions and defaults (become Q61+)

| # | Question | Default |
|---|---|---|
| Q61 | When can item details be edited? | Until the ticket reaches Repair; every edit is audited. Items cannot be removed after Estimate |
| Q62 | How is six months of history seeded when history is append-only? | Only `scripts/seed.ts` may backdate, inside its own transaction |
| Q63 | What do customers see when a business is suspended? | The tracking page still works; staff sign-in shows "workspace suspended"; the agent API refuses |
| Q64 | Downgrade below current staff count? | Allowed; "over limit" warning; no new staff until under the limit |
| Q65 | One QR on every item: how is each item verified at handover? | Each sticker prints "Item n of N"; a scan confirms the ticket and ticks the next unticked item; staff can untick and tick by hand |
| Q66 | "Awaiting parts" as a step or a hold? | A hold reason (exists), with its own badge, filter and board marker |
| Q67 | VAT | 5% default, per business; prices entered without VAT |
| Q68 | Receipt QR | The intake receipt carries a "Track your repair" QR of the **tracking** link, clearly different from the staff sticker |
| Q69 | Who receives emails? | The customer's email when given; nothing otherwise. Each of the four emails can be switched off per business |
| Q70 | Voice minutes billing rounding | Per started minute |
| Q71 | Is the platform owner audited? | Yes: suspend, reactivate, plan or band change, top-up and plan edits write `audit_log` rows in the company's log with actor type `platform` |

---

## 16. New dependencies (need your OK with this plan)

| Package | For | Why this one |
|---|---|---|
| `nodemailer` (+ types) | SMTP email | standard, no native code |
| `pdf-lib` | label, report PDFs at exact size | pure JS (Windows Smart App Control safe), vector drawing |
| `jsqr` | camera QR decoding where `BarcodeDetector` is missing (iOS Safari, Windows Chrome) | pure JS, small |
| `cmdk` (via shadcn `command`) | command bar | shadcn standard |
| `@dnd-kit/core` | Kanban drag and drop | accessible, keyboard support |
| `recharts` | report charts | mature, React 19 support |

Each is pinned at install and recorded in CLAUDE.md; I read its current docs before use.

---

## 17. Risks and demo traps

| Risk | Plan |
|---|---|
| Phone camera needs HTTPS: a phone on `http://192.168.x.x` gets no camera | Demo scanning on the laptop (localhost counts as secure) with the webcam or a USB scanner. For a phone, run the dev server with HTTPS (Next's experimental HTTPS flag, checked in the local Next docs) or a tunnel |
| Camera blocked by our own security headers | `Permissions-Policy: camera=(self)` on `/scan` and the CSP checked in M16 |
| Mailpit needs a Supabase restart | Enable `local_smtp` with an SMTP port in M18 and restart once; documented |
| Multi-item touches many screens and tests | Keep deprecated `item_*` columns mirrored from item 1 so nothing breaks at once |
| QR purpose change breaks AT5 and the QR browser tests | Expected; rewritten in M16 and M23 |
| Scope vs one evening | Order along the demo; cut line in §10 |
| Browser print is not exact-mm | Server PDF is the exact path; browser print is labelled "quick print" |
| Seeded "real-looking" names collide with real companies | All demo names are invented; nothing imitates a real brand |

---

## 17. Change of 2026-12-10: business types and labels (user request after M18)

**What the user asked.** "Super Admin sets the business types; a company's fields come from the type it was given; the company adds its own extra fields. Why does New ticket still offer laptop and car? When is the QR done properly: size of the print, white-labelled per company?" Also: email will go through **Brevo** (free, 300 a day); the user sends the account details later.

**Where things stand.** Today the four types (electronics, vehicles, appliances, other) are fixed in code (`tenancy/defaults/templates.ts`); the Super Admin can pick one when creating a company but cannot add or change them. Each type gives a company one service type, so New ticket shows no choice; the choice appears only for a company with two or more service types (the old `demo` seed has laptop and car, which is what the user saw). Company extra fields already exist (Admin, Fields). Labels: M16 built the designer (exact mm size, logo, name, border, QR position, fields, live preview, exact-size PDF, one per item), but the size comes from the service type's default and cannot be picked when printing.

### M19 contents
1. **Business types as data.** Global tables (D6 allow-list, read by signed-in users, written only by the platform service): `business_types` (`key, name, description, vocabulary jsonb, item_identifier_label, label_width_mm, label_height_mm, is_active, position`) and `business_type_fields` (`business_type_id, key, label, type, options, is_required, is_public, position`). Seeded from today's four templates plus **Mobile phones** and **Laptops**. `businesses.business_type_id` records the type.
2. **Super Admin screen** `/platform/business-types`: list, add, edit name, words, identifier label, default label size and fields (add, reorder, switch off), deactivate. Audited. Changes apply to companies created afterwards. Existing companies keep their copy, so their own changes are never overwritten (assumption Q92). A "copy new fields to existing companies" button adds missing fields only (Q93).
3. **Create company** picks from the active business types (replaces the fixed list). Provisioning copies the type's words, identifier label, fields and label size.
4. **Company fields:** Admin, Fields shows the type's fields marked "from your business type" (the company can hide them, not delete them) and the company's own fields, which it adds, edits and orders freely. Intake shows both.
5. **No service-type choice at intake.** A company has one service type unless its admin adds more in Admin, Service types (kept, under "Advanced"). The old `demo` seed business is reduced to one type; the vehicles demo stays a separate company (Falcon Auto Service).
6. **Labels at print time:** a "Print labels" dialog: choose the preset (size), which items, copies per item, then PDF or browser print. The default preset comes from the business type and can be changed per company. Add common sizes as presets (40×30, 50×25, 50×50, 62×29, 100×50, 100×75 mm) and "custom size".
7. **White-labelled labels and QR:** company logo, name, phone and colour on the label (already possible, now on by default from the type); optional logo in the centre of the QR (error correction raised to H, logo at most 20% of the QR, the PDF and preview check it still decodes with jsQR before saving the preset); QR colour dark-only (must stay readable). The customer tracking QR on the receipt gets the same branding.
8. **Brevo:** no code. Set `SMTP_HOST=smtp-relay.brevo.com`, `SMTP_PORT=587`, `SMTP_USER` (Brevo SMTP login), `SMTP_PASSWORD` (Brevo SMTP key, not the API key), `SMTP_FROM` (an address verified in Brevo). Documented in `.env.example` and DEPLOYMENT.md.
9. **Tests:** cross-tenant reads of the global tables are allowed but writes refused for non-platform users; a type change does not touch existing companies; provisioning copies fields; intake with one type shows no choice; label job with chosen preset and copies; QR with logo decodes.

### New assumptions
| # | Question | Default |
|---|---|---|
| Q92 | Does editing a business type change companies that already use it? | No. It applies to new companies; existing ones keep their copy. |
| Q93 | How do existing companies get a new type field? | Super Admin presses "copy new fields"; only missing keys are added, nothing is changed or removed. |
| Q94 | Can a company delete a field that came from its type? | No, only hide it, so reports across one type stay comparable. Its own fields it may delete. |
| Q95 | Logo inside the QR | Optional, off by default; refused if the result does not decode. |

