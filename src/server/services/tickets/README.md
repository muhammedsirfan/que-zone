# tickets

**Purpose:** intake, ticket detail, ticket lists and the per-ticket timeline.

**Public functions:** `createTicket`, `getTicket`, `listTickets`, `listServiceTypes`, `getTimeline`, `assignTechnician`,
`listItems`, `addItem`, `updateItem`, `removeItem`, `updateCustomFields`.
A ticket has 1 to 10 items (M15). Item and custom field edits need `ticket.update`, lock the ticket, check and bump
`version`, and are allowed only inside `workflow.editWindow` (PLAN Q61, Q75). `tickets.item_*` and
`problem_description` are a deprecated mirror of the first live item, kept in step by `syncMirror`.

**Tables owned:** `tickets`, `ticket_items`.

**Events:** `ticket.created`, `ticket.assigned`, `ticket.updated`.
