# reports

Company reports (spec §8 Reports; M22). Read only: no tables of its own.

**Public functions:** `getReport(actor, range)`, `getReportForExport(actor, range)`, `reportCsv(report)`,
`reportPdf(report)`.

- Reads run through RLS as the person asking (`withActor`, Q121); `report.read` for the screen,
  `report.export` plus the plan feature `reportsExport` for downloads (Q118).
- Definitions of every number are in PLAN Q120; range and buckets in `rules.ts` (Q119).
- Files speak the product's default words, like the API.
