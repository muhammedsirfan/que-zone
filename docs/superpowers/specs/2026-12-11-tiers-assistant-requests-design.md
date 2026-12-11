# Plan tiers redone, an assistant that knows the work, customer requests to staff (design)

User request 2026-12-11 (after a live test on a Premium company). Milestones: M36, M37, M38, built one at a time.
Defaults for everything the user did not say are PLAN §16 Q149–Q156.

## What the user saw
- The plan select on the platform is one long list of nine "plan: band, price" lines.
- A Premium company's status email had the chat button but no call button.
- The chat could not answer "what fixes did you make" or "what did the inspection find".
- "Request a call back" reached nobody: staff get no alert.
- Customers cannot write to the shop.

## Tiers (M36)
| Plan | What it adds |
|---|---|
| Basic | Tickets, labels, tracking link, emails. No AI. |
| Standard | Basic + AI chat and AI web call on the customer's tracking link. |
| Premium | Standard + real AI phone calls (coming soon: shown, not yet sold as working). |

- `plans.features` gains `phone`. The agent API (the phone path) needs `phone`; the web call needs `voice`.
- Migration: Standard gets `voice = true` and 100 included voice minutes (Q149); Premium gets `phone = true`.
  Prices are not changed.
- The web call on the tracking link opens on plan + billing + Gemini key. The company's voice switch
  (`settings.voice.enabled`, Q111) now governs only phone calls (Q150). It was off by default, which is why the
  Premium email had no call button.
- Platform plan picker: step 1 three plan cards (what each includes), step 2 team size, then a quote
  (plan, team size, monthly price, what is included, trial). Used on New company, Start subscription and a
  "Change or upgrade plan" panel on the company's Billing tab, which also shows the difference from the current
  price and warns when the team is larger than the new band. The form still posts `planBand=planId:bandId`, so
  the billing service does not change.

## The assistant knows the work (M37)
- `tracking.getView` (the single data path for chat and call) adds the work reports: inspection findings,
  repair log, test results, estimate notes and handover notes. Superseded rows are left out; long text is cut.
- Staff-only notes still never reach the model (Q151). A prompt rule cannot reliably keep a note secret, so
  the model is given only what the customer may see. The note box says plainly that shared notes are what
  the customer and the assistant see.

## Customer requests (M38)
- The customer can send a message to the shop from the tracking page (and the assistant can pass one on).
  It is stored as a customer note, shown on the ticket and on the tracking page.
- New call-back requests and customer messages appear in a staff "Customer requests" list with a count in
  the menu, on the ticket page, and in an email to the company's contact address (Q154–Q155).
- Kept in `services/tracking` (customer scope), rate limited, text escaped in emails.

## Not in scope
Real phone calls (still a new design), a company choosing its own plan (Q142 stands), price changes.
