# billing

Plans and price bands (global), subscriptions, trials, suspend and reactivate, staff limits, the voice wallet
and its ledger, invoices and warnings (spec §6.5, §9 Billing; M20).

- Staff may only read billing rows of their own business (RLS). Every write goes through this module with
  `withSystem`, after checking `billing.topup` or a `PlatformContext` (PLAN Q102).
- Plans (M36, Q149): Basic (no AI), Standard (`chat` + `voice` = AI chat and web call), Premium (+ `phone`, real
  phone calls through the agent API, coming soon).
- `getEntitlements(businessId)` is the one answer to "what may this business do": status, features, staff limit,
  voice blocked, warnings. A business with no subscription has no limits (Q101).
- The wallet balance changes only with a ledger row, under a row lock (`postLedger`, Q107). Usage-based voice
  is recorded as `usage_charge` and billed on the next invoice.
- Payments are simulated: `ManualPaymentProvider` (platform) and `SimulatedGatewayProvider` (company admin).
- Platform actions on a company are written to that company's `audit_log` with actor type `platform`.
