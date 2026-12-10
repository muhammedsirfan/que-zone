# M29 Page polish: plan

**Spec:** `docs/superpowers/specs/2026-12-10-ui-redesign-design.md` §5.5, §5.6 (page and form ideas).

1. After intake the ticket opens at `/tickets/{id}?new=1` with a "Print labels" prompt (when the person may print
   and the tag is on); "Later" drops it. The labels panel moves up the side column, under the customer.
2. Intake: beside the submit button, "N fields above need fixing" after a failed try (the first field gets focus).
3. `SaveBar` (`components/app/save-bar.tsx`): save, "Saved" and the error in a bar that stays in view, above the
   phone menu. Used by business settings, step names and the label designer.
4. Checks: typecheck, lint, `pnpm test`; intake, full-flow, golden-path, settings, label-preset browser specs.
   The full run (all int and browser tests, screenshots light/dark, phone/tablet) follows the UI ease pass.
