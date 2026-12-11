# alerts

**Purpose:** the staff bell (PLAN Q161). Customer actions that staff should notice: an estimate approved or
declined on the status page, a call-back request, a customer message.

**Public functions** (`index.ts`)

- `recordFromEvent(event)`: called by the event dispatcher for `estimate.approved`, `estimate.rejected`
  (only when the customer decided), `callback.requested` and `customer.message`. One alert per event
  (`event_id` is unique). Errors are logged and swallowed.
- `getBell(actor)`: the newest 20 alerts for tickets the person can read, each marked new or not, and the
  unread count.
- `unreadCount(actor)`: alerts since the person last opened the bell (or the last 7 days, the first time).
- `markSeen(actor)`: the person opened the bell.

**Tables owned:** `staff_alerts` (written only here, with `withSystem`; holds no personal data),
`staff_alert_seen` (one row per person: when they last opened the bell).
**RLS:** an alert is visible only with `app.can_read_ticket(ticket_id)`, so a technician sees only alerts on
tickets they can open.
