# fields

Custom ticket fields a business defines (M11): text, number, date, yes/no, choice.

- Definitions live in `custom_field_definitions`; values live in `tickets.custom_fields` as `{ key: value }`.
- Only `workflow.manage` changes definitions. Anyone who may read or create tickets may list them.
- A field's `key` and `type` never change. Archive instead of delete; archived fields still show on old tickets.
- Values are never written to audit, events or logs: only keys (PLAN Q57, Q60).
- The value schema (`buildValuesSchema`) is in `src/shared/schemas/fields.ts` and runs on the client and the server.
