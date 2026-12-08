# tickets

**Purpose:** intake, ticket detail, ticket lists and the per-ticket timeline.

**Public functions:** `createTicket`, `getTicket`, `listTickets`, `listServiceTypes`, `getTimeline`, `assignTechnician`.
`assignTechnician` gives a ticket to a technician. Editing ticket details is not built.

**Tables owned:** `tickets`.

**Events:** `ticket.created`, `ticket.assigned`.
