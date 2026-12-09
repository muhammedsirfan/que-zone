# records

**Purpose:** what was found, quoted and decided on a ticket (stage records, PLAN §5.3).

**Public functions** (`index.ts`)

- `recordInspection`, `createEstimate`
- `recordApproval(actor, { …, then? })`: saves the decision on the latest estimate and, with `then`, moves
  the ticket in the same transaction.
- `correctRecord(actor, table, id, fields)`: a new row that supersedes the current one.
- `listRecords(actor, ticketId)`: `{ current, previous }` per record type.

Repair, test and handover records join in milestone M6.

**Rules:** append-only; refused on closed tickets; correcting needs the same permission as recording.
`decidedAt` is wall-clock time in the business time zone.

**Events emitted:** `inspection.recorded`, `estimate.created`, `estimate.approved`, `estimate.rejected`
(payload: `recordId`, and `supersedesId` on a correction). **Consumed:** none.

**Tables owned:** `inspections`, `estimates`, `approvals`, `repair_entries`, `test_results`, `handovers`.
