# events

**Purpose:** domain events, so later modules can react without editing core code.

**Public functions:** `emit(tx, actor, type, aggregateType, aggregateId, payload)`. Subscribers and the
dispatcher arrive in milestone M4.

**Tables owned:** `events`.
