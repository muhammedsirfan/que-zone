# M28 Super admin portal: plan

**Spec:** `docs/superpowers/specs/2026-12-10-ui-redesign-design.md` §5.4. Template = ideas only (§5.6).

1. **Reads** in `services/platform/portal.service.ts` (+ `tests/integration/platform-portal.int.test.ts`):
   `getNavCounts` (companies, overdue invoices), `listAllInvoices(filter: due|overdue|paid|all)`,
   `getVoiceSummary` (voice companies, this month's calls, low/paused), `listActivity({businessId?, kind?})`
   (platform audit log + subscription events + platform wallet payments, newest first), `getSystemStatus`
   (email mode, app address, database reachable, version; no secrets). `CompanyRow.voiceFeature`,
   `counts.trialsEnding`. Privacy: none of them carries customer or ticket text (tested).
2. **Menu** `platformNav(text, counts)`: Dashboard, Companies (badge), Billing (overdue badge), Voice; Catalogue:
   Plans, Business types; System: Activity log, System status. "New company" is the primary button.
3. **Pages:** `/platform` dashboard (stat cards, needs attention with one action each, newest companies, charts,
   latest activity); `/platform/companies` table (find, status/plan/type filters, sort, 20 a page);
   company page tabs `?tab=overview|billing|voice|activity`; `/platform/billing` (filters, mark paid, periods
   ready to invoice); `/platform/voice`; `/platform/activity` (company and kind filters); `/platform/system`;
   New company as three numbered steps on one page (temporary password rule unchanged).
4. **Checks:** typecheck, lint, `pnpm test`, the new int test, `tests/e2e/platform.spec.ts` (every page from the
   menu with axe, company list search, company tabs).

Rulings: activity merges three sources because company actions are not in `platform_audit_log`; "run billing now"
is per company for periods that ended (a global run would invoice every company at once).
