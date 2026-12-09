# M15 Multi-item intake: implementation plan

> Executed natively (executing-plans). Spec: `docs/superpowers/specs/2026-12-09-commercial-platform-design.md` §2.4, §6.1, §8 (New ticket, Ticket page), §9 (Intake), §10 (M15), Q61.

**Goal:** a ticket holds one to ten items (type, brand, model, identifier, accessories, condition, problem). Reception takes them in on a fast form with an optional signature. Items, custom field values and photos can be corrected after intake. Search finds a ticket by serial or plate.

## Global constraints
- CLAUDE.md golden rules. Strings in `STRINGS`; text naming an item uses `{item}`. No `console.*`.
- `tickets.item_*` and `problem_description` stay and mirror the first live item (deprecated; labels, lists and search keep working).
- Item edits, custom field edits and photo removal need `ticket.update` (admin, manager, reception). Every change locks the ticket row, checks `expectedVersion`, bumps `version` and writes an audit row.
- Edit window (Q61): items and custom fields change while the ticket is open and before the `repair` step; items can be removed only before the `estimate` step, and never the last one. The rule lives in `services/workflow` (stage `position`); a service type without that step allows edits while the ticket is open.

## Decisions (logged as PLAN Q72 to Q76)
- Q72: problem is per item; item 1's problem is required, other items' problem is optional.
- Q73: at most 10 items per ticket; at most 20 accessories per item, 60 characters each.
- Q74: removing a photo needs `ticket.update`, so technicians (who may add photos) cannot remove them.
- Q75: the custom field edit window is the same as the item window (before Repair).
- Q76: the signature is a PNG stored as photo kind `signature`; it does not count toward the photo limit, is not shown in the photo grid and follows the photo upload switch.

## Tasks
1. **Schema.** `ticket_items` (`id, business_id, ticket_id, position, item_type, brand, model, identifier, accessories text[], condition_notes, problem, created_at, updated_at, created_by, deleted_at`), `unique(id, business_id)`, FK `(ticket_id, business_id)`, index `(business_id, upper(identifier))`. `PHOTO_KINDS` gains `signature`. Custom migration: RLS + FORCE, revoke, grants (SELECT, INSERT, UPDATE on editable columns), policies by `app.can_read_ticket`, touch trigger, backfill one item per ticket.
2. **Workflow.** `workflow.editWindow(actor, ticketId)` → `{ edit, remove }`.
3. **Tickets service.** `IntakeSchema.items[]` + `intakeNote`; `createTicket` inserts items and the intake note; `listItems`, `addItem`, `updateItem`, `removeItem`, `updateCustomFields`; `syncMirror`. `getTicket` returns items and `editWindow`; `listTickets` returns `itemCount`.
4. **Photos.** `kind` on upload; signature excluded from limit and grid; `getSignature`; `removePhoto` (soft delete, audited).
5. **Search.** Identifier match through `EXISTS` on `ticket_items`.
6. **Intake form.** Item rows (`useFieldArray`), "Add another {item}", Enter moves to the next field, accessory chips, intake note, signature pad.
7. **Ticket page.** Items panel (edit, add, remove), custom fields edit, signature, photo remove.
8. **Fixtures and seed.** `makeTicket` adds item 1; `fillTables`; `seed-backdate` TABLES; every `createTicket` caller sends `items`; a few multi-item seed tickets.
9. **Tests.** Unit: `IntakeSchema` items. Int `items.int.test.ts`: two items mirror item 1, edit refused at Repair, remove refused after Estimate and for the last item, stale version refused, technician refused, search by serial, custom field edit, photo remove, cross-tenant read of `ticket_items`. Re-run intake, search, photos, labels, service-types, triggers and AT3 int files.
10. **Verify and commit:** typecheck, lint, `pnpm test`, those int files, `db:reset && db:seed`, look at the screens; commit `feat(m15): …`.
