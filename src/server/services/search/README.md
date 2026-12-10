# search

**Purpose:** finding and counting tickets. Read-only; owns no tables.

**Public functions** (`index.ts`)

- `searchTickets(actor, filter)`: `TicketFilterSchema` filters, 25 per page, newest first;
  `nextBefore` pages on.
- `dashboardCounts(actor)`: open tickets per step, assigned to me, on hold, overdue.

Both follow the `ticket.read` scope. **Events:** none.

**M23:** `quickSearch(actor, q)` for the command bar (Q125): tickets via `searchTickets`, customers via `customers.searchCustomers`.
