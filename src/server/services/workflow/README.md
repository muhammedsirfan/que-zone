# workflow

**Purpose:** the only code that moves tickets between stages, holds them or closes them. Stages, moves, roles
and conditions are database rows; this module only interprets them.

**Public functions:** `transition`, `getAvailableTransitions`, `setHold`, `releaseHold`, `completeTicket`,
`listStages`, `listHistory`, `initialStageId`, `recordCreated`, `recordAssigned`, `validateWorkflow`, `editWindow`
(what may still change on a ticket, from step positions: edit before `repair`, remove before `estimate`).

**Adding a condition:** add its key to `guard-keys.ts` and its check to `guards.ts`.

**Tables owned:** `workflow_stages`, `workflow_transitions`, `ticket_history`.

**Events:** `ticket.stage_changed`, `ticket.hold_changed`, `ticket.closed`, `ticket.reopened`.
