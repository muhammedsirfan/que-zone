# tracking

**Purpose:** what a customer sees and does with the link `/t/{token}` (spec §3, §9; PLAN Q87–Q88). No sign-in:
the token proves access.

**Public functions** (`index.ts`)

- `getView(token)`: one whitelisted `TrackingView` or null. The base facts come from `qr.getPublicStatus`;
  this adds the timeline (public step labels), public notes (`is_internal = false`, never internal ones),
  the current estimate with lines and total, whether a callback is open, and `workReports` (M37, Q151): the newest
  version of each inspection, repair entry, test result and handover note, cut at 1500 characters.
- `decide(token, { estimateId, decision, name })`: the customer approves or declines. Runs as actor kind
  `customer` through `records.recordApproval` with `then`, so the decision and the step move happen together.
  Rate limited. A stale estimate or another step is refused by the records service.
- `requestCallback(token, { preferredTime?, note? })`: one open request per ticket.
- `sendMessage(token, { message })` (M38): a `callback_requests` row with `kind = 'message'`; 5 an hour. Both
  emit an event that emails the company's contact address.
- `listCallbacks(actor, ticketId)`, `markCallbackDone(actor, id)`: staff (`ticket.update` to mark done).

**Privileged:** reads through `withSystem`, writes through `withCustomerScope` (the only user of it).
**Tables written:** `callback_requests` (here), `approvals` and the ticket step (through other modules).
**Events:** `callback.requested`.
