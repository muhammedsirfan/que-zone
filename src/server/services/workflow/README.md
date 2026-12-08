# workflow

**Purpose:** the data-driven ticket workflow. The only code allowed to change a ticket's stage, hold,
resolution or closed state.

**Public functions (M2):** `validateWorkflow(definition)`, `GUARD_PARAMS`. The engine (`transition`,
`getAvailableTransitions`, `setHold`, …, PLAN §7.4) arrives in milestone M4.

**Tables owned:** `workflow_stages`, `workflow_transitions`, `ticket_history`.

**Events:** none yet.
