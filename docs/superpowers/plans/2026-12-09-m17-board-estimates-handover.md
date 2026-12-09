# M17 Board, estimates, handover: implementation plan

> Executed natively (executing-plans). Spec: `docs/superpowers/specs/2026-12-09-commercial-platform-design.md` §4 (awaiting parts, estimate, board, handover), §6.2, §8 (Tickets, Handover, Print), §9 (Estimate, Handover), §10 (M17), §15 (Q65 to Q68).

**Goal:** a kanban board next to the list; estimates built from lines with VAT; a handover that needs every item ticked (by scan or by hand) before the ticket closes; "awaiting parts" as its own badge and filter; an intake receipt and a handover note to print.

## Decisions (logged as PLAN Q83 to Q86)
- Q83: ticking a handover item uses the existing `handover.record` permission, not a new `handover.check` key (same three roles, no permission migration). Revisit if a role must tick but not record.
- Q84: the tick is append-only. `handover_item_checks` has a `checked` flag; "unticking" is a new row with `checked = false`. An item is ticked when its newest row since the ticket entered Handover says `checked`. Close guard `all_items_checked` reads that.
- Q85: an estimate stays one row per version. `estimate_lines` hold its lines (append-only, saved with the estimate). The tax rate is `settings.tax.rateBp` (default 500 = 5%) and is copied onto the estimate, so a later rate change never alters an old estimate. `amount_minor` stays the total. The old single `amount` input still works (no lines, no tax) so seeds and older tests keep working.
- Q86: the board drag calls the normal `transition`. If the engine refuses (a record or guard is missing, role not allowed), the card opens the ticket so the next-step box can do it. Each card also has a "Move to" select, so touch and keyboard users do not need drag. The board shows open tickets only (up to 100 newest).
- The intake receipt's "Track your repair" QR (Q68) needs the tracking token from M18; M17 prints the receipt without it.

## Tasks
1. **Schema + migration.** `estimates` + `subtotal_minor`, `tax_rate_bp`, `tax_minor` (backfill subtotal = amount); `estimate_lines`; `handover_item_checks`; unique `(id, ticket_id, business_id)` on `ticket_items`; RLS + grants (D24); close guard added to every existing handover stage; `fillTables` rows; seed-backdate `TABLES`.
2. **Pure maths.** `shared/domain/estimate.ts` `computeEstimate(lines, rateBp, currency)` (integer maths, half-up). Unit tests.
3. **Estimate service.** `EstimateFields` takes `lines[]` or legacy `amount`; server computes; `listRecords` returns each estimate's lines; correction copies the lines. Form: line rows, live total.
4. **Handover checks.** `records.setItemCheck`, `records.scanItemCheck` (resolves the scan, wrong ticket refused, ticks the next unticked item), `listRecords().handoverItems`; guard `all_items_checked`; `HandoverChecklist` with a scan box; the handover form is disabled until all are ticked.
5. **Awaiting parts.** `holdReason` on the summary; badge in list and board; `parts` filter.
6. **Board.** `/tickets?view=board`, columns by step, cards, drag + "Move to" select, filters kept.
7. **Print.** `/tickets/[id]/receipt` and `/tickets/[id]/handover-note`, `?format=a4|thermal` (80 mm).
8. **Tests.** Unit: estimate maths, schema. Int: `estimate-lines.int.test.ts`, `handover-check.int.test.ts`, cross-tenant for both new tables via `fillTables`. Older int tests that close tickets without ticking items are fixed in M23.
9. **Verify and commit:** typecheck, lint, `pnpm test`, new int files, `db:reset && db:seed`, look at the screens; commit `feat(m17): …`.
