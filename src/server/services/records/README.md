# records

**Purpose:** what was found, quoted, decided, repaired, tested and handed over on a ticket (PLAN §5.3).

**Public functions** (`index.ts`)

- `recordInspection`, `createEstimate`, `recordRepair`
- `recordApproval(actor, { …, then? })` and `recordTestResult(actor, { …, then? })`: with `then`, the ticket
  moves in the same transaction; a refused move saves nothing.
- `recordHandover`: records the collection and closes the ticket (`workflow.completeTicket`).
- `correctRecord(actor, table, id, fields)`: a new row that supersedes the current one.
- `listRecords(actor, ticketId)`: the records, plus `canAdd` and `canChange` for this person.

**Rules:** append-only. A record is added or changed only on an open ticket at that record's step, with the
record permission. Repair, test and handover rows are separate per visit to the step; earlier visits are
fixed. `decidedAt` and `collectedAt` are wall-clock time in the business time zone.

**Events emitted:** `inspection.recorded`, `estimate.created`, `estimate.approved`, `estimate.rejected`,
`repair.recorded`, `test.recorded`, `ticket.handed_over` (payload: `recordId`, and `supersedesId` on a
correction). **Consumed:** none.

**Tables owned:** `inspections`, `estimates`, `approvals`, `repair_entries`, `test_results`, `handovers`.
