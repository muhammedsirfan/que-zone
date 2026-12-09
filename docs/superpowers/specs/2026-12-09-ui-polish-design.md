# M12: UI polish (design)

**Why:** the staff app works but looks basic. The user wants a good, professional SaaS level (not top-notch) that can be delivered to real clients, in the style of modern dashboards, and still easy to understand.

**Approach (user approved):** restyle the shared pieces and rework the key screens. Rejected: restyle only (dashboard stays basic); full redesign with animation and dark mode (more than asked, risks tests).

**Goals:** design foundation (page background, cards, borders, type scale, consistent status colours); cleaner sidebar/shell with sticky page header; dashboard with stat cards and a "tickets by step" chart; ticket list as table on desktop and cards on phone (one DOM); clearer ticket page; consistent forms, login, empty states.

**Non-goals:** dark mode, animation, public status page, print label, any logic/permission/schema change.

**Constraints:** all text in STRINGS with vocabulary tokens; controls at least 44px; per-business `--brand-primary`; one DOM for phone and computer; no new dependencies.

**Testing (user request):** light. Typecheck and lint only, then show screenshots; fix e2e selectors later if the user asks.

**Left to builder:** exact spacing, icons (lucide), chart as plain CSS bars.
