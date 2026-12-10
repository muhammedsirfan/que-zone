# M27 Dashboards per person: plan

**Goal:** `/dashboard` shows the view that fits each person's work (spec §5.3), picked from permissions only.

**Spec:** `docs/superpowers/specs/2026-12-10-ui-redesign-design.md` §5.3, §5.6 (template = ideas only).

## Global constraints
- Views come from `can()`/`scopeOf()`, never role names. Words in `en.ts`, tokens for ticket/item/technician.
- No new packages. Controls at least 44 px. Motion respects `prefers-reduced-motion`.
- Numbers come from existing services; new read helpers live in those modules.

## Tasks
1. **Pure rules** `src/shared/domain/dashboard.ts` (+ test):
   - `dashboardViews(subject) → { frontDesk, myJobs, shopFloor, health }`:
     frontDesk = `ticket.create` and no `report.read`; myJobs = `ticket.read` scope `assigned`;
     shopFloor = `report.read`; health = `billing.read` or `business.settings.manage`.
   - `trend(current, previous) → { direction: 'up'|'down'|'flat', change: number }` (change = current − previous).
   - `greeting(hour) → 'morning'|'afternoon'|'evening'` (5–11, 12–16, else evening).
   - `weekStart(day: 'YYYY-MM-DD') → 'YYYY-MM-DD'` (Monday).
   - `daysBetween(from, to)` whole days between two `YYYY-MM-DD` values.
   - `doNextOrder(tickets, today)`: overdue first, then earliest expected date, no date last, then oldest number.
2. **Search counts** (`services/search`): filter flag `unassigned` (schema + `searchTickets`);
   `dashboardCounts` adds `receivedToday`, `doneThisWeek`, `doneLastWeek` (closed and not cancelled, weeks start
   Monday in the business time zone), `unassigned`, `waitingParts`. Int test in `search.int.test.ts`.
   Ticket list filters get a "Not assigned" box.
3. **StatCard**: optional `trend` (arrow + "+3 vs last week", tone by whether up is good) and a short entrance
   and hover lift (`motion-safe:` only).
4. **Dashboard page** split into `dashboard/views/*.tsx`:
   - Front desk: greeting with first name, "Find a customer" field that opens the command bar, cards (taken in
     today, ready to collect, waiting approval, call back), lists: ready for collection (handover step, oldest
     first), waiting for the customer's OK (approval, days waiting), open callbacks with "Mark done".
   - My jobs: cards (mine open, overdue, waiting for parts, done this week), "Do next" in `doNextOrder`, then
     waiting for parts / on hold.
   - Shop floor: cards (open, overdue, done this week with trend, median turnaround this week from `getReport`),
     needs attention (overdue, not assigned, on hold), workload by technician bars, open by step bars.
   - Business health (on top for those who may see it): plan + trial days left, staff used of limit, voice balance,
     setup progress, each a link; only the plan line when nothing needs attention.
   - Anyone else: the M26 general view.
5. **Checks**: typecheck, lint, `pnpm test`, the search int test, `shell`/`a11y` browser specs on the dashboard,
   screenshots of each role's dashboard. Commit `feat(m27): …`, tick CLAUDE.md.
