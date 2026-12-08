# events

**Purpose:** domain events, so later modules can react without editing core code. Events are saved with the
change that caused them, then delivered after commit.

**Public functions:** `emit(tx, actor, type, aggregateType, aggregateId, payload)`, `subscribe(type, handler)`
(register in `subscribers.ts`), `dispatchPending()`.

**Tables owned:** `events`.
