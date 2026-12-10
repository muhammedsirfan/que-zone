# M20: Plans, billing, Super Admin

Design: `docs/superpowers/specs/2026-12-09-commercial-platform-design.md` §5.3, §6.5, §7, §8 (Billing, Super Admin),
§9 Billing. Branch `m14-commercial`. Payments are simulated only.

## Decisions (to PLAN §16)
- Q101 A business without a subscription (made by scripts and tests, or before M20) has no plan limits and counts
  as active. The platform owner can start one from the company page. New companies from `/platform/new` get one.
- Q102 Billing tables are read-only to staff (SELECT for the own business); every write goes through
  `services/billing` with `withSystem`, after the service has checked the permission (`billing.topup`) or the
  platform context.
- Q103 MRR = monthly band price of subscriptions that are `active` or `past_due`. Trials are not revenue. The growth
  chart is M22.
- Q104 "Run billing" (platform, per company) makes an invoice for the current period: band price plus voice usage
  charged in `usage` mode since the last invoice; due in 7 days; the period moves on a month. An open invoice past
  its due date shows as overdue and the subscription as `past_due` (worked out when read, no scheduler).
- Q105 "Inactive" = no ticket created in the last 14 days.
- Q106 Platform actions on a company are written to that company's `audit_log` with actor type `platform` (Q71),
  and plan edits to `platform_audit_log` (Q96).
- Q107 Wallet maths: balance and ledger change in one transaction under a row lock on `voice_wallets`. Voice is
  blocked when prepaid, auto-block on and balance ≤ 0, or usage mode with a cap reached. Charging is built and
  tested here; calls start in M21.
- Q108 Platform screens show times in Asia/Dubai (the platform owner's zone); company screens use the company's
  time zone. A suspended company's staff see only a "suspended" page; the customer tracking pages stay open.

## Steps
1. Schema: global `plans`, `plan_bands` (migration seeds Starter and Voice with three bands each, AED);
   tenant `subscriptions`, `subscription_events`, `voice_wallets`, `wallet_ledger`, `invoices` (RLS: select own
   business only, no write grants; fillTables rows; cross-tenant test); `actor_type` + `platform`; permissions
   `billing.read`, `billing.topup` (admin; existing businesses by migration).
2. `services/billing`: plans and bands (overlap check), subscriptions (start, change plan/band, extend trial,
   suspend, reactivate, voice settings), entitlements and warnings, staff limit (`QZ_PLAN_LIMIT`), wallet
   (top-up through `PaymentProvider`: `ManualPaymentProvider`, `SimulatedGatewayProvider`; `chargeVoice`),
   invoices (run billing, mark paid).
3. `services/platform`: aggregates only (MRR, counts, per-company tickets this month and open, last activity,
   warnings). No customer, ticket or note fields ever selected.
4. Screens: `/platform` overview + companies; `/platform/companies/[id]`; `/platform/plans`; New company gets plan,
   band, trial days; `/admin/billing`; staff layout shows "workspace suspended"; users page shows the limit.
5. Seed: subscriptions, wallets and an invoice for the demo companies.
6. Tests: band overlap, ledger maths and block rules (unit); entitlements, staff limit, concurrent charges,
   suspend, privacy of platform aggregates, cross-tenant (integration).
