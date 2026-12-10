# M24: Harden and hand over

Design: `docs/superpowers/specs/2026-12-09-commercial-platform-design.md` §10 (M24), §11 (tests), §13 (demo
script), §14 (deferred). Branch `m14-commercial`.

## Steps
1. Fresh local data: `pnpm db:reset && pnpm db:seed`, `pnpm workflow:check`.
2. `pnpm check` (lint, typecheck, `pnpm test`, full `pnpm test:int`). Fix every failure: a test that changed by
   design (QR, tracking, items, menus) is updated to the new behaviour; a real bug is fixed in the code.
3. Every browser spec (`pnpm test:e2e`). Same rule. Specs known to be at risk: `intake`, `full-flow`,
   `custom-fields` (item rows since M15), `service-types` (M19 "start from"), `estimate-approval` (estimate lines),
   `roles` (admin menu).
4. `README.md`: what it is, feature map (staff app, customer pages, platform owner, agent API), run it, demo
   logins, commands, how it is built, where the docs are.
5. `docs/DEMO-SCRIPT.md`: the 5-minute script of spec §13, written against the seeded companies and checked
   against the screens.
6. Deferred list (spec §14 plus what milestones left out) in `docs/DEFERRED.md`.
7. PLAN (§15 milestone list, §16 open questions), SRS (features added since M11), `docs/DEMO.md`, CLAUDE.md
   "Current status".
8. Commit `feat(m24): …` (or `test(m24)`/`fix(m24)` for the test and bug fixes).
