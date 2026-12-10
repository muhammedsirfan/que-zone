# M34 Three plans and AI credits — Implementation Plan

> Native execution in this session (project process, CLAUDE.md). Steps use `- [ ]`.

**Goal:** Basic / Standard / Premium plans priced by 1-3, 4-7, 8-10 staff, monthly included chats and voice minutes, extra use from prepaid credits.

**Architecture:** plan rows carry `features.chat`, `included_chats`, `included_voice_minutes`, `chat_price_minor`. New tenant table `chat_sessions` meters chats. `billing/rules.ts` gains pure `splitUsage` maths; `billing` gains `chargeChatInTx` and period usage reads; `chargeVoiceInTx` uses included minutes first. Assistant opens chat and call separately.

**Spec:** `docs/superpowers/specs/2026-12-10-plans-and-signin-link-design.md`

## Global Constraints
- Prices (fils): basic 14900/24900/34900, standard 24900/39900/54900, premium 44900/69900/94900; bands 1-3, 4-7, 8-10.
- Included: standard 300 chats; premium 300 chats + 100 voice minutes. Chat 25 fils, voice 100 fils a minute. Packs 100/250/500 AED.
- Report exports: standard and premium. Keys `basic`, `standard`, `premium` (old `starter` → `basic`, `voice` → `premium`, rows kept).
- New tenant table: RLS + revoke/grant (staff read own, writes only via `withSystem` in billing/assistant), composite FKs, `fillTables` row, cross-tenant coverage.

## Review Focus
- Prepaid, balance 0, included chats left: chat still opens; after the allowance, chat refused with balance 0 and auto-block.
- A call that crosses the included minutes: only the minutes past the allowance are charged.
- Usage mode (post-paid): charges recorded for the invoice, balance unchanged (as voice today).
- Basic plan: neither chat nor call link on the tracking page; Standard: chat only.
- New period: usage counts reset (counts read from `current_period_start`).

### Task 1: schema + migration + rules
**Files:** `src/server/db/schema/platform.ts` (plans columns), new `src/server/db/schema/assistant.ts` (`chat_sessions`), schema index, `pnpm db:generate` + `pnpm db:custom m34_plans` (RLS, data move, bands), `shared/schemas/billing.ts` (`PlanFeaturesSchema.chat`, `PlanSchema` new fields), `billing/rules.ts` (+ test), `tests/fixtures/data.ts`.
- [ ] `includedSplit(units, used, included) → { included: number; charged: number }` with unit tests (crossing, none left, none included).
- [ ] `entitlements` input gains `usage {chats, chatsIncluded, voiceMinutes, voiceMinutesIncluded}`; output gains `usage`, `chatBlocked`; balance blocks only when nothing included is left. Unit tests.

### Task 2: charging + assistant gate
**Files:** `billing/wallet.service.ts`, `billing/billing.service.ts` (period usage in `getBillingState`, plan fields in `listPlans`/`savePlan`), `assistant/assistant.service.ts` (`openAssistant(token, kind)`; `chat` records a session on the first message via `billing.recordChatInTx`), `tracking` (`chat`/`voiceCall` flags), `/t/[token]` pages, `voice` gate, ledger kind `chat_charge` in enums.
- [ ] Int tests in `tests/integration/plans.int.test.ts`: included chat costs 0; 301st chat charged 25 fils; prepaid at 0 refuses chat; voice call over allowance charges only the extra minutes; Basic refuses chat.
- [ ] Update existing int tests and seeds from `starter`/`voice` keys.

### Task 3: screens
**Files:** `/admin/billing` (plan, included vs used bars, "AI credits", pack buttons), `/platform/plans` (new fields), new-company plan select text, strings, README/DEMO notes.
- [ ] typecheck, lint, `pnpm test`, new + touched int tests, `db:reset && db:seed`; commit `feat(m34): …`; update CLAUDE.md status.
