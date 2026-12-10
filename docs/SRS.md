# Cue Zone: Software Requirements Specification

| | |
|---|---|
| Version | 2.0 (covers M1 to M35 and the browser-test fixes of 2026-12-10) |
| Date | 2026-12-10 |
| Status | Draft for review by the project lead |
| Product | Cue Zone, a configurable multi-tenant service-ticketing platform with a customer AI assistant |
| Source of truth | `docs/PLAN.md` (design and decisions Q1 to Q148), the code on `main`, and the designs in `docs/superpowers/specs/` (commercial platform, UI redesign, customer assistant, plans and sign-in link) |

**How to read this document.** Sections 1 to 3 say what the product is and who uses it. Section 4 follows one repair from the front desk to handover. Sections 5 to 12 list the requirements by area. Section 16 lists everything that is **not yet done**: planned work, known gaps, things not checked by hand, and what must happen before going live.

**Status values.** *Built* means it works in the current code and has tests. *Partial* means part of it works; the gap is stated. *Planned* means agreed, not built. *Proposed* means a suggestion that needs the lead's approval. *Superseded* means replaced by another requirement (kept so old references still resolve).
**Priority.** Must, Should or Could.
**Verification.** Test (automated), Demo (shown to a reviewer) or Inspection (review of a document or setting).

**What changed since 1.1.** Product name is Cue Zone (Q140). New company admins get a sign-in link instead of a temporary password (M33). Three plans, Basic, Standard and Premium, with included AI use and AI credits (M34). A customer AI assistant on the tracking link: text chat and a live web voice call in English, Arabic and Hindi (M31, M32). Customer emails go through Brevo (M30), in the Cue Zone design (Q144). New app shell, a dashboard per person, the platform portal pages and a public front page (M26 to M29, M35). Phone calls with an AI agent are the next phase (section 7.4).

---

## 1. Introduction

### 1.1 Purpose
This document says what Cue Zone shall do, for whom, and how we will know it does it. It is written for the project lead and the team, and lists honestly what is built and what is not.

### 1.2 Product in one paragraph
Cue Zone lets a service business (laptop, phone and electronics repair, car service, appliance repair, and similar) take items in, track each job through a series of steps, and hand it back. Every item gets a QR sticker that staff scan to open the job. The customer gets a tracking link by email: they see where the job is, approve or decline the estimate, ask for a callback, and chat or talk with an AI assistant that knows only their job. Many businesses use one installation and each sees only its own data. Each business carries its own name, logo, colour, words, service types, intake fields, step names and label designs. A platform owner creates businesses, sells them one of three plans priced by team size, and runs trials, suspensions and AI credits. Phone calls to an AI agent are the next phase.

### 1.3 Scope
**In scope, built:** staff sign-in and roles; customers; tickets with several items, photos and a signature; the workflow engine; inspection, estimate (lines and VAT), approval, repair, testing and handover records; handover checklist, receipts and handover notes; notes; hold; search, board and per-person dashboards; audit, history and an activity log; QR stickers, label designer, label PDFs and scanning; customer tracking page; customer emails through Brevo; customer AI chat and live web voice call (English, Arabic, Hindi); business settings, branding and customisation; business types; plans, billing, AI credits and simulated payments; voice agent API and keys; reports with CSV and PDF; platform owner portal; public front page; installable web app shell.

**In scope, planned:** phone calls with an AI agent (section 7.4); SMS and WhatsApp; offline work with sync; Arabic right-to-left layout.

**Out of scope:** a real payment gateway (payments are simulated); customer login accounts; native mobile apps; self sign-up for companies.

### 1.4 Definitions
| Term | Meaning |
|---|---|
| Business, company (tenant) | One service company using the product. |
| Platform owner (Super Admin) | The product owner. Creates companies, sells plans. Cannot see any company's tickets or customers. |
| Staff | People who work for a company: admin, manager, reception (front desk), technician. |
| Customer | A person who brings items for service. Has no login; uses the tracking link. |
| Ticket (job) | One service request with a number the customer can quote. Holds one or more items. |
| Item | One thing brought in (a laptop, a phone, a car). Each item gets its own sticker. |
| Service type | A kind of job a company offers (for example "Laptop repair"). It has its own steps, fields and label design. |
| Business type | A platform template (electronics, laptops, mobile, vehicles, appliances, other) that a new company starts from. |
| Step (stage) | One point in the job's journey: Intake, Inspection, Estimate, Approval, Repair, Testing, Handover, Cancelled. |
| Transition, guard | A move between steps; a guard is a check the move must pass (for example "an estimate exists"). |
| Hold | A flag that pauses a ticket (waiting for parts or the customer). |
| Stage record | A saved form for a step: inspection, estimate, approval, repair entry, test result, handover. |
| Sticker (tag) | The QR code on an item; opens the job for staff (`/s/…`). |
| Tracking link | The customer's own link to their job (`/t/…`); separate from the sticker. |
| Assistant | The AI that answers the customer in chat or a web voice call, from the tracking link. |
| AI credits | A company's prepaid balance, used for chats and voice minutes beyond what the plan includes. |
| RLS | Row-level security: the database itself blocks one company from reading another's rows. |
| PWA | A website that can be installed like an app. |

---

## 2. Overall description

### 2.1 System context
```mermaid
flowchart LR
  PO[Platform owner] -->|companies, plans, credits| APP
  ST[Staff: admin, manager, reception, technician] -->|web app / installed PWA| APP
  CU[Customer] -->|tracking link: status, approve, callback| APP
  CU -->|chat and web voice call| AS[AI assistant on Gemini]
  AS -->|tools bound to the tracking link| APP
  CU -.->|phone call, next phase| PH[Phone line + AI agent]
  PH -.->|agent API| APP
  APP[Cue Zone app and services] --> DB[(Postgres with row-level security)]
  APP --> FS[(Private photo storage, public logo storage)]
  APP -->|email| EM[Brevo SMTP]
  APP -.->|planned| MSG[SMS / WhatsApp]
```
Dashed lines are planned, not built.

### 2.2 User classes
| Class | Needs | Sees |
|---|---|---|
| Platform owner | Create a company from a business type with its first admin; plans, bands, trials, suspensions, AI credits; system status | Company list, counts, revenue and usage; never tickets or customers |
| Admin | Run the company: staff, settings, branding, service types, steps, fields, labels, billing, voice settings, plus everything below | Everything in their company |
| Manager | Run the floor: all tickets, assign, approve, reopen, reports, activity log | All tickets and customers; no settings, users or billing |
| Reception | Take items in, talk to customers, record approval, hand over, handle callbacks | All tickets and customers; no technical records |
| Technician | Inspect, estimate, repair, test | Only tickets assigned to them, and the customer contact on those |
| Customer | Know where the job is, approve the estimate, ask questions | One job through its tracking link, nothing else |
| AI assistant (chat, web call) | Answer the customer from the job's public facts, book a callback | Only what the customer's tracking page shows |
| AI phone agent (next phase) | Answer verified callers, add notes, book callbacks | Only the verified caller's ticket, through the agent API |

### 2.3 Constraints
- One web application, TypeScript, on Next.js 16, Supabase (Postgres, Auth, Storage) and Drizzle. Pinned versions in `CLAUDE.md`; no upgrades without approval.
- Staff belong to exactly one company.
- Target market: GCC (default UAE, AED, Asia/Dubai); India also supported per company. Staff interface is English; the customer assistant speaks and writes English, Arabic and Hindi.
- The assistant runs on Google Gemini (`gemini-4-live` for calls, a Flash-Lite model for chat). The free tier is for demo data only; billing must be on before real customers (Q133).
- Email goes through Brevo SMTP. The sender is still a Gmail address for the demo (Q132).

### 2.4 Assumptions and dependencies
- The host sets the `x-forwarded-for` header correctly (rate limits depend on it, Q44).
- `GEMINI_API_KEY` is set; without it the assistant links are hidden and ticketing keeps working.
- `APP_BASE_URL` is final before labels are printed (stickers carry it).
- Phone calls depend on a telephony provider and UAE rules on internet calling and recording, not yet checked (section 7.4, R-10).

---

## 3. Platform and white-labelling

### 3.1 Platform owner portal (`/platform`)
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| PL-01 | Let the platform owner create a company by choosing a business type and a plan and entering the first admin's name and email | Must | Built | Test |
| PL-02 | Show a temporary password once at creation | Must | Superseded by PL-06 (M33). Other staff still get a temporary password (SEC-05) | Test |
| PL-03 | List companies in a searchable, paged table with plan, status, staff count and activity; a company page with tabs (overview, billing, voice, activity) and a sign-in link box | Should | Built | Demo |
| PL-04 | Keep the platform owner's login free of any company membership, so it cannot read tickets or customers | Must | Built | Test |
| PL-05 | Let the platform owner suspend and reactivate a company, reset a password or delete a company | Could | Partial: suspend and reactivate built; delete not built; password reset only through the sign-in link (PL-07) | Demo |
| PL-06 | Email the first admin a one-use "set your password" link (24 h) and show the same link to copy, with whether the email went out | Should | Built (Q137) | Test |
| PL-07 | Make a new sign-in link and email it again while the first admin has not yet set a password; refuse after that | Should | Built | Test |
| PL-08 | Show a platform dashboard: revenue (MRR) and company growth charts, trials ending, payments due, suspended companies, companies needing attention | Must | Built | Demo |
| PL-09 | Pages for billing (invoices, due), voice and AI use across companies, platform activity log, and system status (database, email login check, failed customer emails in the last 7 days) | Should | Built (Q147) | Demo |

### 3.2 Business types (templates)
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| BT-01 | Offer business types from the database: electronics, laptops, mobile, vehicles, appliances, other; the platform owner can add, edit and switch them off | Must | Built (M19) | Test |
| BT-02 | Copy the type's words, a service type, a label design, intake fields and the default roles, permissions, steps and transitions into the new company once, at creation | Must | Built | Test |
| BT-03 | Let each company then diverge by editing its own copy; later type changes do not alter existing companies unless the owner copies new fields to them | Must | Built | Test |

### 3.3 White-labelling and customisation
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| WL-01 | Show the company's name, logo and colour in the staff app, on labels and on the tracking page, from one source | Must | Built | Test |
| WL-02 | Accept only a company colour dark enough for white text (4.5:1); default is Cue green `#0a7d5a` (Q143) | Should | Built | Test |
| WL-03 | Let an admin set contact details (phone, email, address, website) shown to customers | Must | Built | Test |
| WL-04 | Let an admin choose what the tracking page shows and switch it off | Should | Built | Test |
| WL-05 | Let a company rename four words (item, technician, repair, ticket; singular and plural) across staff screens, emails and the tracking page | Should | Built | Test |
| WL-06 | Let an admin add, rename and switch off service types (never delete; the last active one stays) | Must | Built | Test |
| WL-07 | Let an admin define custom intake fields per service type (text, number, date, yes/no, choice), mark which show publicly, and switch them off | Should | Built | Test |
| WL-08 | Let an admin rename steps, the customer-facing step text and the move buttons; keys, order and rules never change | Should | Built | Test |
| WL-09 | Let an admin design labels (size, fields, QR colour and logo) with a live preview and choose a default per service type | Must | Built | Test |
| WL-10 | Let a company use its own web address, app icon and branded sign-in page | Could | Partial: branded sign-in `/w/{slug}`, logo and favicon built; own web address not built | Demo |
| WL-11 | Let an admin add, remove and reorder steps and build a form per step | Could | Planned | Demo |
| WL-12 | Let staff edit custom field values and item details after intake | Should | Partial: item details editable before Repair (Q61); custom field values not editable (Q57) | Test |
| WL-13 | Upload a company logo to public storage and use it as the favicon | Should | Built (M14) | Test |
| WL-14 | Light and dark mode for staff | Could | Built (M14) | Demo |

### 3.4 Plans, billing and AI credits
Prices are AED a month by number of active staff (Q139; seeded prices are placeholders until the lead confirms them):

| Staff | Basic | Standard | Premium |
|---|---|---|---|
| 1 to 3 | 149 | 249 | 449 |
| 4 to 7 | 249 | 399 | 699 |
| 8 to 10 | 349 | 549 | 949 |
| Included each month | none | 300 AI chats | 300 AI chats and 100 voice minutes |

Beyond what is included: AED 0.25 a chat and AED 1.00 a voice minute, from AI credits. Credit packs: AED 100, 250, 500.

| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| BL-01 | Offer the plans Basic, Standard and Premium with price bands by number of active staff, editable by the platform owner; bands may not overlap; more than 10 staff gets a custom band | Must | Built (M34) | Test |
| BL-02 | Give each company a subscription: trial, active, payment due, suspended; the owner can change plan, extend a trial, suspend and reactivate, each written to the audit log | Must | Built | Test |
| BL-03 | Refuse a new active staff member above the plan's band, with a message that says what to do | Must | Built | Test |
| BL-04 | Lock features by plan: AI chat (Standard, Premium), AI voice (Premium), report export (Standard, Premium) | Must | Built | Test |
| BL-05 | Keep AI credits as a prepaid wallet with an append-only ledger, top-ups, charges, a low-balance warning and an automatic pause of the AI at zero; tickets keep working | Must | Built | Test |
| BL-06 | Produce invoices and mark them paid; payments go through a simulated provider | Should | Built (simulated) | Test |
| BL-07 | Show the platform owner revenue, growth, trials, payments due and companies needing attention, with counts only | Must | Built | Test |
| BL-08 | Let the platform owner manage business types and the fields each type gives a new company | Should | Built | Test |
| BL-09 | Count included use per billing period (chats when the customer sends the first message; voice minutes as started minutes of ended calls), then charge credits (prepaid) or the invoice (usage mode) | Must | Built (Q138, Q139) | Test |
| BL-10 | Show the company admin a billing page: plan cards with the current plan marked, what is included and used this month, credit balance, packs, invoices | Must | Built | Demo |
| BL-11 | Let a company change its own plan | Could | Not built by decision (Q142): the platform owner changes plans | Demo |

---

## 4. The end-to-end flow

The IDs in brackets are the requirements that deliver each part.

1. **Set-up.** The platform owner creates a company from a business type and a plan. The first admin gets a "set your password" email; the owner can also copy the link (PL-01, PL-06). The admin follows the welcome checklist: details, logo, colour, label, staff, first ticket (UX-03).
2. **Customise.** The admin adjusts service types, fields, step names, words and label designs (WL-05 to WL-09).
3. **Intake.** Reception types the customer's phone. An existing customer is found with earlier jobs; a new one is added. Reception adds one or more items, the problem, priority, expected date, photos and the customer's signature, and saves. The ticket gets a number such as `QZ-000123` and the customer gets a "received" email with the tracking link (CU-01, TK-01 to TK-13, NO-01).
4. **Label.** The ticket opens with a "Print labels" prompt: one label per item, as an exact-size PDF (QR-05).
5. **Assign.** An admin or manager assigns a technician (TK-09).
6. **Inspection.** The technician scans the sticker, which opens the job, records findings and photos and moves it on (QR-03, QR-08, SR-01).
7. **Estimate.** Lines with quantities and prices, VAT at the company's rate (SR-02). The customer gets an email with the total.
8. **Approval.** The customer approves or declines on the tracking page, or reception records the decision (SR-03, QR-09).
9. **Repair.** Repair entries; the job can be put on hold for parts or the customer (SR-04, WF-07).
10. **Testing.** Pass moves to Handover; fail returns to Repair. Each step is emailed to the customer once (SR-05, NO-01).
11. **Handover.** Staff tick each item, by hand or by scanning its sticker, record who collected it, and print a receipt or handover note. This closes the ticket (SR-06, SR-09, WF-05).
12. **Any time.** The customer opens the tracking link: timeline, public notes, estimate, a callback request, and the AI assistant by chat or web call (QR-09, AS-01 to AS-12). Staff search, filter, use the board and their dashboard (SD-01 to SD-10). Every change is in the timeline and the activity log (AU-01 to AU-04).
13. **Exceptions.** A ticket can be cancelled from any open step. An admin or manager can reopen a closed or cancelled ticket with a reason (WF-06).
14. **Next phase.** The customer phones the company's number and talks to the AI agent (section 7.4).

```mermaid
stateDiagram-v2
  [*] --> Intake
  Intake --> Inspection: technician assigned
  Inspection --> Estimate: findings recorded
  Estimate --> Approval: estimate exists
  Approval --> Repair: approved
  Approval --> Handover: rejected (returned unrepaired)
  Repair --> Testing: repair recorded
  Testing --> Repair: test failed
  Testing --> Handover: test passed (repaired)
  Handover --> [*]: every item ticked, handover recorded (closed)
  Intake --> Cancelled
  Inspection --> Cancelled
  Estimate --> Cancelled
  Approval --> Cancelled
  Repair --> Cancelled
  Testing --> Cancelled
  Handover --> Inspection: reopen
  Cancelled --> Intake: reopen
```

---

## 5. Access control and roles

### 5.1 Requirements
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| SEC-01 | Check every action against the user's permissions through one function, never by role name in screens or services | Must | Built | Test |
| SEC-02 | Support two scopes: `all` and `assigned` (technicians see only tickets assigned to them) | Must | Built | Test |
| SEC-03 | Keep each company's data separate; the database blocks cross-company reads and writes even if application code is wrong | Must | Built | Test |
| SEC-04 | Give each company its own copy of roles and permissions | Should | Built | Test |
| SEC-05 | Have no public sign-up. Admins create staff with a temporary password shown once, changed at first sign-in | Must | Built | Test |
| SEC-06 | Stop an admin from deactivating or demoting themselves | Should | Built | Test |
| SEC-07 | Not expose app tables through the database's public API; the browser reaches data only through the server | Must | Built | Test |
| SEC-08 | Keep sign-in cookies httpOnly | Must | Built | Inspection |
| SEC-09 | Rate-limit sign-in, tracking pages, the assistant, the API and the agent API | Must | Built | Test |
| SEC-10 | Forgot password: an email link to set a new password; invite and reset links land on `/account/password` | Must | Built (M18, M33) | Test |
| SEC-11 | Agent API keys are stored hashed, shown once, and never sent to a browser | Must | Built | Test |

### 5.2 Default permission matrix
A = all, S = assigned tickets only, blank = none. Each company can change its own copy.

| Permission | Admin | Manager | Reception | Technician |
|---|---|---|---|---|
| Edit settings, branding, words | A | | | |
| Manage users and roles | A | | | |
| Manage service types, label designs, steps, fields | A | | | |
| Billing: view, buy credits | A | | | |
| Voice and assistant settings, agent keys | A | | | |
| Voice call log (read) | A | A | | |
| Reports (view; export where the plan allows) | A | A | | |
| Activity log | A | A | | |
| Callback requests | A | A | A | |
| View dashboard | A | A | A | S |
| View customers | A | A | A | S (contact of assigned tickets only) |
| Create and edit customers | A | A | A | |
| View tickets | A | A | A | S |
| Create and edit tickets and items | A | A | A | |
| Assign technician | A | A | | |
| Move a ticket between steps | A | A | A | S |
| Put on hold and release | A | A | A | S |
| Reopen a closed ticket | A | A | | |
| Record inspection, repair, test | A | A | | S |
| Create estimate | A | A | | S |
| Record approval, record handover, tick handover items | A | A | A | |
| Add notes, read internal notes, upload photos | A | A | A | S |
| Manage stickers and tracking link, print labels | A | A | A | |

Individual moves also depend on the role listed on that transition; the customer role is on the two Approval moves (tracking page). Agent permissions (`agent.lookup`, `agent.note`) belong to no staff role; only an agent key has them (Q109).

### 5.3 Who can do what, by person
- **Platform owner:** companies, plans, credits and system status only.
- **Admin:** everything in the company. Cannot be locked out by self-demotion.
- **Manager:** runs tickets end to end, assigns, approves, reopens, reports, activity log. No settings, users or billing.
- **Reception:** intake, customers, approval, handover, labels, tracking links, callbacks. Cannot assign (Q30), cannot record technical work.
- **Technician:** own tickets only: inspect, estimate, repair, test, notes, photos, hold. Cannot start inspection by moving from Intake (PLAN §7.2 row 1). No customer list.

---

## 6. Functional requirements

### 6.1 Customers
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| CU-01 | Find a customer by phone (normalised to E.164 using the company's country) and show their earlier tickets | Must | Built | Test |
| CU-02 | Keep one customer per phone number per company | Must | Built | Test |
| CU-03 | Record name, phone, email, preferred language (English, Arabic, Hindi) and recording consent | Must | Built | Test |
| CU-04 | Let reception, manager and admin search, view and edit customers | Must | Built | Test |

### 6.2 Tickets and intake
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| TK-01 | Create a ticket from the intake form: customer, service type, items, problem, priority, expected date | Must | Built | Test |
| TK-02 | Number tickets per company: prefix (default `QZ`), dash, six-digit sequence that never resets | Must | Built | Test |
| TK-03 | Allow the prefix to change only before the first ticket exists | Should | Built | Test |
| TK-04 | Require customer name, phone, service type and problem | Must | Built | Test |
| TK-05 | Record per item: type, brand, model, identifier (serial or plate), problem | Must | Built | Test |
| TK-06 | Support priority low, normal, high, urgent (display only) | Should | Built | Test |
| TK-07 | Hold the expected date in the company time zone; overdue = before today and not closed; show "Due" and an overdue badge on list, board and ticket | Should | Built | Test |
| TK-08 | Store custom intake fields defined for the service type | Should | Built | Test |
| TK-09 | Let admin and manager assign and unassign a technician | Must | Built | Test |
| TK-10 | Fix a ticket's service type after intake | Must | Built | Test |
| TK-11 | Keep a version number that rises on each change and protects against two people editing at once | Must | Built | Test |
| TK-12 | Hold several items on one ticket; add, edit and remove items before Repair (remove before Estimate) | Must | Built (M15) | Test |
| TK-13 | Capture the customer's signature at intake | Should | Built (M15) | Test |
| TK-14 | Open the new ticket with a "Print labels" prompt | Should | Built (M29) | Demo |

### 6.3 Photos
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| PH-01 | Attach photos to a ticket (kinds: intake, inspection, repair, handover, other) | Must | Built | Test |
| PH-02 | Accept JPEG, PNG, WebP up to 10 MB, compressed in the browser to 1600 px, at most 20 per ticket | Must | Built | Test |
| PH-03 | Upload straight to private storage with a signed upload token, then confirm size and type on the server | Must | Built | Test |
| PH-04 | Show photos only through short-lived signed links, for people with access to the ticket | Must | Built | Test |
| PH-05 | Remove a photo (hidden, file kept for the audit trail); needs `ticket.update`, so technicians cannot (Q74) | Should | Built | Test |

### 6.4 Workflow engine
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| WF-01 | Move tickets through Intake, Inspection, Estimate, Approval, Repair, Testing, Handover, plus Cancelled | Must | Built | Test |
| WF-02 | Keep steps and transitions as data per company and service type | Must | Built | Test |
| WF-03 | Apply the default transitions: forward moves, Approval to Handover when rejected, Testing back to Repair when failed, cancel from any open step | Must | Built | Test |
| WF-04 | Check guards on a move (technician assigned, inspection recorded, estimate exists, approval decision, repair recorded, latest test result, handover recorded, all items checked); unknown guards fail closed | Must | Built | Test |
| WF-05 | Close a ticket only when the handover is recorded; set the resolution (repaired, returned unrepaired, cancelled) | Must | Built | Test |
| WF-06 | Let only admin and manager reopen, with a reason | Must | Built | Test |
| WF-07 | Support hold (waiting for parts, waiting for customer, other); a held ticket cannot move except to cancel | Must | Built | Test |
| WF-08 | Make each move one atomic action that refuses stale moves, repeats safely with an idempotency key, and writes history, audit and an event | Must | Built | Test |
| WF-09 | Show only the moves the person's role can take; blocked moves show greyed with what is missing | Should | Built | Test |
| WF-10 | Let only the workflow module change step, hold, resolution or closed state (database trigger and architecture test) | Must | Built | Test |
| WF-11 | Validate every company's workflow data with a check command | Should | Built | Test |
| WF-12 | Board view: drag a ticket or pick "Move to"; offer only moves the workflow and role allow; a refused move says why | Should | Built (M17, fix after M34) | Test |

### 6.5 Stage records
All records are append-only. A correction is a new row pointing at the old one.

| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| SR-01 | Record inspection findings | Must | Built | Test |
| SR-02 | Record an estimate as lines (description, quantity, unit price), subtotal, VAT at the company rate, total; revisions create new rows | Must | Built (M17) | Test |
| SR-03 | Record the approval decision on a specific estimate with who decided, when and through which channel (staff or tracking page) | Must | Built | Test |
| SR-04 | Record repair entries | Must | Built | Test |
| SR-05 | Record test results (passed or failed) with notes | Must | Built | Test |
| SR-06 | Record handover: collected-by name, time, notes | Must | Built | Test |
| SR-07 | Accept a record only on an open ticket at that record's step | Must | Built | Test |
| SR-08 | Make an old approval stop counting when the estimate changes | Must | Built | Test |
| SR-09 | Handover checklist: tick every item by hand or by scanning its sticker before the ticket can close | Must | Built (M17) | Test |
| SR-10 | Print a receipt and a handover note (A4 or thermal); the receipt carries the tracking QR | Should | Built | Demo |

### 6.6 Notes
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| NT-01 | Add notes, internal or shared | Must | Built | Test |
| NT-02 | Hide internal notes from people without permission, from the tracking page, and from the AI assistant and agent | Must | Built | Test |
| NT-03 | Let only the author correct a note, keeping the original | Should | Built | Test |

### 6.7 Search, board and dashboards
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| SD-01 | Search tickets by number, phone ending or item identifier | Must | Built | Test |
| SD-02 | Filter by step, technician, date range, on hold, overdue, awaiting parts, unassigned, open only; quick-list chips | Must | Built | Test |
| SD-03 | Page results by ticket number | Should | Built | Test |
| SD-04 | Dashboard counts linking to the matching list | Should | Built | Demo |
| SD-05 | A list of what needs doing now | Should | Built | Demo |
| SD-06 | Limit counts and lists to the person's scope | Must | Built | Test |
| SD-07 | Reports from history (received, finished, turnaround, revenue, open by step, workload, voice use) with CSV and PDF export | Could | Built (`/reports`, Q120) | Test |
| SD-08 | A dashboard per person, chosen by permissions: front desk, my jobs, shop floor, business health, with trends and days waiting | Should | Built (M27) | Demo |
| SD-09 | Command bar (Ctrl/⌘ K): search tickets and customers and jump to pages, without putting a phone number in an address | Should | Built (Q125) | Test |
| SD-10 | Board view of open tickets by step | Should | Built (M17) | Demo |

### 6.8 QR stickers, labels, scanning and the tracking page
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| QR-01 | Give every ticket a signed QR token; the sticker carries the staff address `/s/<token>`; the customer has a separate tracking link `/t/<token>` the sticker cannot open; secrets outside the database, rotatable | Must | Built | Test |
| QR-02 | Let staff regenerate or switch off the sticker and, separately, the tracking link | Must | Built | Test |
| QR-03 | A signed-in staff member with access who scans a sticker lands on the ticket; signed out, they sign in and come back | Must | Built | Test |
| QR-04 | Show the customer only public data: number, item summary (no serial or plate), customer-facing step, hold with a generic reason, expected date, company name, logo, colour and contact; "Finished and collected" once closed (Q146). Never internal notes, photos or other customers | Must | Built | Test |
| QR-05 | Print one label per item ("Item n of N") as an exact-size PDF; choose design, size, items and copies at print time | Must | Built | Test |
| QR-06 | Same response for unknown, switched-off and malformed links; rate limited; noindex and no-referrer | Must | Built | Test |
| QR-07 | Support label printers directly (ZPL, ESC/POS) | Could | Planned | Demo |
| QR-08 | Scan a sticker with the camera or a USB scanner from any staff page and open the ticket | Must | Built | Test |
| QR-09 | Tracking page: timeline, public notes, current estimate, approve or decline, ask for a callback, and links to the AI chat and web call when the plan allows | Must | Built | Test |

### 6.9 Audit, events and history
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| AU-01 | Keep an append-only audit log of who changed what and when, without raw phone or email | Must | Built | Test |
| AU-02 | Show a ticket timeline merging history, notes, records and photos | Must | Built | Demo |
| AU-03 | Record domain events in the same transaction as the change and deliver them after commit, one dispatch at a time per process | Must | Built (Q148) | Test |
| AU-04 | An activity log screen with filters and plain words | Should | Built (`/admin/audit`, Q127) | Demo |
| AU-05 | A platform audit log of the owner's actions, and an audit row for every agent API request | Must | Built | Test |

### 6.10 Admin
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| AD-01 | Users: list, create, change role, deactivate; show the plan's staff limit | Must | Built | Test |
| AD-02 | Settings, branding, service types, fields, steps, words, label designs, tax rate, notification switches, voice and assistant | Must | Built | Test |
| ST-01 | Settings: name, time zone, currency, default country, ticket prefix, contact, photo limits, tracking page options | Must | Built | Test |
| AD-03 | Reactivate a deactivated user from a screen | Should | Planned | Test |
| AD-04 | Welcome checklist for a new company, with a "Get set up" card until done or dismissed | Should | Built (Q126) | Demo |

### 6.11 Notifications
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| NO-01 | Email the customer when a ticket is received, its step changes, the estimate is ready (with the total) and it is ready for pickup; each step once per ticket; each kind can be switched off | Should | Built through Brevo SMTP (M30, Q145, Q148) | Test |
| NO-02 | Send staff push notifications for new assignments and step changes | Could | Planned | Test |
| NO-03 | Log every message sent, without raw contact details; never send the same event twice | Must | Built | Test |
| NO-04 | Send SMS and WhatsApp with consent per channel | Should | Planned (stubs behind `NotificationChannel`) | Test |
| NO-05 | Use one email design: Cue Zone header and buttons, the company's name and logo, and call and chat buttons when the assistant is offered | Should | Built (Q144) | Demo |
| NO-06 | Send the tracking link to the customer by email from the ticket page | Must | Built | Test |

### 6.12 App shell, front page and installable app
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| PWA-01 | Be installable on phone and desktop with its own icon | Must | Built | Test |
| PWA-02 | Open an offline page and cache static files only; never cache ticket or personal data | Must | Built | Inspection |
| PWA-03 | Adapt to phone, tablet and computer (sidebar that folds on computers, top and bottom bars with "More" on phones), touch targets 44 px or more | Must | Built (M26) | Test |
| PWA-04 | Work offline and sync later with an outbox and idempotency keys, flagging conflicts | Must | Planned | Test |
| PWA-05 | Show online or offline state and what is waiting to sync | Should | Planned | Demo |
| PWA-06 | Right-to-left layout for Arabic | Should | Planned | Test |
| PWA-07 | Prompt to update when a new version is ready | Could | Planned | Test |
| UX-01 | Menus built from the person's permissions, grouped by kind of work | Must | Built (M26) | Test |
| UX-02 | A public front page for signed-out visitors: what the product does, how a job moves, features, plans on sale; no sign-up form; noindex | Should | Built (Q141) | Demo |
| UX-03 | Split sign-in page with the Cue Zone logo; company-branded sign-in at `/w/{slug}` | Should | Built (M35) | Demo |
| UX-04 | Confirm risky actions in one dialog; loading skeleton on the dashboard; empty states | Should | Built (Q128, Q129) | Demo |

---

## 7. Customer AI assistant and voice

### 7.1 Assistant: chat and web voice call (built, M31, M32)
The assistant lives on the tracking link. It knows only that one job: its facts come from the same whitelisted view as the tracking page, and its two tools (`get_ticket_status`, `request_callback`) take no ticket number and are bound to the link on the server. Chat uses a Gemini Flash-Lite model over REST. The web call uses `gemini-4-live`: the server mints a one-use token with the whole set-up locked in, and the browser talks to Google directly.

| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| AS-01 | Offer a text chat about the job in English, Arabic or Hindi, as the company allows | Must | Built | Test |
| AS-02 | Offer a live web voice call in the browser in English, Arabic or Hindi, with captions, mute and hang-up | Must | Built | Test |
| AS-03 | Let the customer choose the language before starting and change it | Must | Built | Test |
| AS-04 | Answer only from the job's public facts and tools; never guess a date, price or cause; never read internal notes or other jobs | Must | Built | Test |
| AS-05 | Book a callback from the conversation; it appears in the staff callback queue | Must | Built | Test |
| AS-06 | Tell the customer they are talking to an AI | Must | Partial: shown on the chat and call pages ("Answers come from an AI assistant…"); not spoken at the start of the call | Inspection |
| AS-07 | Not approve estimates, change the job or take payments; ignore instructions hidden in data | Must | Built | Test |
| AS-08 | Offer the chat only on Standard and Premium and the call only on Premium, when credits allow and `GEMINI_API_KEY` is set; otherwise hide the links | Must | Built | Test |
| AS-09 | Limit a call to 10 minutes; charge by the server clock; close abandoned calls at the cap; keep the provider's usage for cost study | Must | Built (Q136) | Test |
| AS-10 | Rate-limit chat turns (30 per job per 10 minutes) and calls per link and per address | Must | Built | Test |
| AS-11 | Keep ticketing working when the AI service fails | Must | Built | Test |
| AS-12 | Store a transcript and summary of each conversation | Should | Not built: chat keeps nothing (Q134), call captions are shown but not saved | Test |
| AS-13 | Hand a live conversation to a person | Should | Partial: the assistant books a callback; no live transfer | Demo |

### 7.2 Voice agent API (built, M21)
For a future phone agent: voice settings per company (languages, greeting, hours), hashed API keys shown once, `/api/v1/agent/*` for config, lookup (the caller's phone must match the ticket's customer), notes, callbacks, call start and end with per-started-minute metering, a simulator, a call log (`/admin/voice`) and a callback queue (`/callbacks`).

### 7.3 Phone-agent requirements (carried over, for the phone phase)
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| VA-01 | Hold a live voice conversation about a ticket in Arabic, Hindi and English | Must | Built for web calls (AS-02); phone planned | Demo |
| VA-02 | Let the customer choose the language before the call and change it | Must | Built for web calls (AS-03) | Test |
| VA-03 | Say at the start that the caller is speaking with an AI | Must | Partial (AS-06) | Test |
| VA-04 | Verify identity before sharing details. Web: holding the tracking link is the proof. Phone: caller's number matches the customer **and** the caller states the ticket number | Must | Built for web; phone: number match built in the agent API, ticket-number step planned | Test |
| VA-05 | Answer only from stored data; never invent prices or dates; never use internal notes | Must | Built (AS-04) | Test |
| VA-06 | Repeat back ticket numbers, dates and amounts to confirm | Should | Planned | Test |
| VA-07 | Let the customer ask for a person at any time; hand over complaints, price disputes and safety issues | Must | Partial (AS-13) | Test |
| VA-08 | Log a callback request with a summary when no one is available or the AI is unsure | Must | Built | Test |
| VA-09 | Save a summary, transcript, language, duration and outcome | Must | Partial: language, duration, cost and outcome saved; transcript and summary not (AS-12) | Test |
| VA-10 | Record a new complaint only as a draft ticket for staff to confirm | Should | Planned | Test |
| VA-11 | Make call links open one ticket only; calls use a one-use token | Must | Built | Test |
| VA-12 | Ask for consent before recording and follow each country's data rules | Must | Planned (no recording is made today) | Inspection |
| VA-13 | Start replies within about 1.5 seconds and stop speaking when interrupted | Must | Not measured; barge-in not checked with a real microphone | Test |
| VA-14 | Keep ticketing working if the AI service fails | Must | Built | Test |
| VA-15 | Allow the speech provider to be swapped | Should | Built (`VoiceProvider` interface) | Demo |
| VA-16 | Track minutes and cost per call and per company; let admins set greeting, hours and languages | Should | Built | Demo |
| VA-17 | Offer chat when a call cannot connect | Should | Built (the call page links to chat) | Test |

### 7.4 Phone calls with an AI agent (next phase, not designed)
Cost per minute = phone provider fee + Gemini Live audio (about USD 0.015 to 0.03 a minute) + platform fee if a hosted service is used. Voice plan prices must cover all of it. Measured provider usage is stored per call (`call_sessions.provider_usage`).

| Route | What it means | Trade-off |
|---|---|---|
| Build it ourselves | Twilio Media Streams plus our own bridge to Gemini Live | Cheapest per minute; we write and run the bridge server |
| LiveKit Agents | Open source, Gemini Live plugin, phone lines through SIP | We host it; moderate work |
| Vapi or Retell | Hosted service, least code | Their per-minute fee on top (about USD 0.07 to 0.14 a minute in total); check which Gemini models they support |

| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| PC-01 | Answer calls to a company's phone number with the AI agent, through the built agent API | Must | Proposed | Demo |
| PC-02 | Get a phone number per company (or a shared one) from the chosen provider | Must | Proposed | Inspection |
| PC-03 | Meet UAE (and other GCC) rules on internet calling and recording; a local telecom partner or SIP trunk may be needed, since local UAE numbers can be hard to get from foreign providers | Must | Proposed: not checked | Inspection |
| PC-04 | Run on paid Gemini (billing on); consider Vertex AI if data must stay in a region | Must | Proposed | Inspection |
| PC-05 | Receive provider call events (webhooks) | Should | Proposed (Q115: not built) | Test |

---

## 8. Data model

Every tenant table has `business_id` and row-level security. Child rows point to their parent by `(id, business_id)`, so a row can never reference another company. Money is minor units plus currency. Times are UTC. Phones are E.164. Global tables (no `business_id`, allow-list D6): `businesses`, `permissions`, `rate_limit_buckets`, `plans`, `plan_bands`, `business_types`, `business_type_fields`, `platform_audit_log`.

| Area | Tables |
|---|---|
| Tenancy | businesses (settings, branding, words, voice and notification settings), business counters, memberships |
| Access | permissions, roles, role permissions, member roles, agent API keys |
| Customers | customers |
| Tickets | tickets, ticket items, ticket photos (incl. signature) |
| Configuration | service types, custom field definitions, workflow stages, workflow transitions, label presets |
| Stage records | inspections, estimates, estimate lines, approvals, repair entries, test results, handovers, handover item checks |
| History | ticket history, notes, audit log, events |
| Customer contact | notification log, callback requests |
| AI and voice | call sessions, chat sessions |
| Billing | subscriptions, subscription events, voice wallets (AI credits), wallet ledger, invoices |
| Platform | plans, plan bands, business types, business type fields, platform audit log |
| Protection | rate limit buckets |

Append-only (updates and deletes blocked): notes, ticket history, audit log, every stage record, wallet ledger.

---

## 9. External interfaces
| Interface | Purpose | Status |
|---|---|---|
| Browser (camera, microphone, file picker) | Staff app, scanning, photos, web voice call | Built |
| USB barcode scanner (keyboard input) | Scan stickers on any staff page | Built |
| Supabase Auth | Staff sign-in, invite and reset links | Built |
| Supabase Storage | Private photos; public company logos | Built |
| Printer (browser, PDF) | Labels at exact mm size, receipts, handover notes | Built |
| REST API `/api/v1` | Tickets and search | Built |
| Agent API `/api/v1/agent/*` | Phone agent: config, lookup, notes, callbacks, calls | Built (no phone provider yet) |
| Brevo SMTP | Customer emails, welcome and auth emails | Built (sending domain pending) |
| Google Gemini API (REST and Live WebSocket) | Assistant chat and web call | Built (free tier; billing pending) |
| SMS, WhatsApp provider | Customer messages | Planned |
| Telephony (Twilio, LiveKit SIP, Vapi or Retell) | Phone calls | Proposed |
| Payment gateway (Stripe, Telr, Network International) | Real payments | Out of scope (simulated) |

---

## 10. Non-functional requirements
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| NFR-01 | HTTPS only, strict content security policy with a per-request nonce, standard security headers; microphone allowed only for the call | Must | Built | Inspection |
| NFR-02 | Validate every input on client and server with the same schemas | Must | Built | Test |
| NFR-03 | Never log, audit or emit a raw phone or email | Must | Built | Test |
| NFR-04 | Rate limits on tracking pages, sign-in, the API, the agent API and the assistant | Must | Built | Test |
| NFR-05 | Accessibility basics: semantic HTML, labelled inputs, visible focus, 44 px targets, AA contrast (automated axe checks) | Must | Built | Test |
| NFR-06 | Lighthouse mobile performance 80 on the ticket list and tracking page | Should | Not yet measured (Q50) | Test |
| NFR-07 | All user-facing text in one strings file, ready for translation | Must | Built | Inspection |
| NFR-08 | Business logic in service modules that the UI and the APIs both call | Must | Built | Test |
| NFR-09 | Show times in the company time zone, store them in UTC | Must | Built | Test |
| NFR-10 | A health check endpoint | Should | Built | Test |
| NFR-11 | Automated unit, integration, acceptance, architecture and browser tests, run in CI | Must | Built locally; CI workflow exists, its latest result not checked for this document | Test |
| NFR-12 | Deployable on any host | Should | Built | Inspection |
| NFR-13 | No phone sideways scrolling on staff pages at 375 px and 768 px; dark mode without contrast loss | Should | Built (checked M23, M35) | Demo |

---

## 11. Acceptance criteria
| ID | The release is accepted when | Checks |
|---|---|---|
| AC-01 | One ticket passes all seven steps with full history, and illegal jumps are refused | WF-01 to WF-08 |
| AC-02 | A rejected estimate ends correctly, and a failed test returns to Repair | WF-03, SR-03, SR-05 |
| AC-03 | Each role can do only what section 5.2 allows; technicians see only assigned tickets | SEC-01, SEC-02 |
| AC-04 | Company A cannot reach company B's data through the app, the APIs, storage or the database | SEC-03, SEC-07 |
| AC-05 | A sticker opens the right ticket, a switched-off link stops working, and the tracking page and assistant never show internal notes | QR-01 to QR-06, NT-02, AS-04 |
| AC-06 | Changing the label size changes the printed size | QR-05, WL-09 |
| AC-07 | Changing a transition in the database changes behaviour with no code change | WF-02 |
| AC-08 | The platform owner can create a company and its admin, and cannot see its tickets | PL-01, PL-04, PL-06 |
| AC-09 | A company's name, logo, colour and words appear on the staff app, labels and tracking page | WL-01, WL-05 |
| AC-10 | Two items go from intake to handover with labels, customer approval on the tracking page and scanned handover (golden path) | TK-12, QR-05, QR-09, SR-09 |
| AC-11 | Plan limits hold: staff above the band refused, locked features refused, AI pauses at zero credits while tickets keep working | BL-03 to BL-05, BL-09 |
| AC-12 | The assistant answers from the job's facts in English, Arabic and Hindi and books a callback | AS-01 to AS-05 |
| AC-13 (phone phase) | A caller who fails verification hears no ticket details; no call contains an invented price or date; at least 8 in 10 pilot calls are handled correctly | VA-04, VA-05, PC-01 |
| AC-14 (later) | A ticket created offline syncs with no loss and no duplicate | PWA-04 |

Automated tests exist for AC-01 to AC-12. Latest record (2026-12-10, after the browser-test fixes): typecheck and lint clean, 222 unit and architecture tests, 391 integration and acceptance tests. The full browser suite last ran at M35 (95 passed, 4 skipped by design, 7 failed and then fixed, with their specs re-run green); it has not been re-run since the latest fixes. The assistant was checked against Google with a fake microphone (chat in English and Hindi, call in English and Arabic).

---

## 12. Out of scope
A real payment gateway (billing, invoices and credits work with simulated payments); customer login accounts; native apps; company self sign-up (Q141); a form builder; adding or removing steps in the UI; deleting data from the UI (soft delete only; retention policy later).

## 13. Risks
| ID | Risk | Response |
|---|---|---|
| R-01 | A database query outside the access wrapper bypasses row-level security | Import restriction, architecture test, tenancy tests through the real path |
| R-02 | Free hosting tiers may not allow commercial use | Host-neutral code; alternatives in the deployment guide |
| R-03 | Free database limits and pausing | Photo compression; health check; upgrade triggers noted |
| R-04 | Library upgrades break the build | Versions pinned; no upgrades without approval |
| R-05 | Small QR labels hard to scan | Short token, error correction, QR logo checked by a decoder |
| R-06 | QR secret leaks or is rotated | Key id in the token, several secrets accepted, rotation documented |
| R-07 | Personal data leaks into logs | Redaction, audit masking, ids-only events, log capture test |
| R-08 | Workflow data edited into an invalid graph | Check command and test; guards fail closed |
| R-09 | Gulf Arabic and mixed Hindi-English recognised poorly | Test with native speakers on a real microphone |
| R-10 | Internet-calling and recording rules, especially UAE | Local legal advice before phone launch (PC-03) |
| R-11 | Phone number approvals take time | Web call first (done) |
| R-12 | Offline sync conflicts | Flag for review; test on several devices |
| R-13 | Gemini free tier: Google may use the conversations; rate limits | Demo data only; billing on before real customers (Q133) |
| R-14 | Customer emails filed as spam from a Gmail sender | Verified sending domain in Brevo (DKIM, SPF, DMARC) before going live (Q132) |
| R-15 | AI cost above what the plan charges | Included use capped, credits prepaid, AI pauses at zero, usage stored per call |
| R-16 | Prompt injection through shop data or the customer | Facts marked as data; tools bound to the link on the server; nothing beyond the tracking view reachable |

## 14. Open questions
Decisions already made are in `docs/PLAN.md` section 16 (Q1 to Q148). Closed since 1.1: web call before phone (done, M32); email provider (Brevo, M30); product name (Cue Zone, Q140). Still open:

| ID | Question |
|---|---|
| OQ-01 | Which GCC country launches first? |
| OQ-04 | How long are call records kept, and should transcripts be stored at all (AS-12)? |
| OQ-05 | What is the running-cost target per call or per month, and are the placeholder plan prices final? |
| OQ-06 | What counts as a call "handled correctly", and is 8 in 10 measured in total or per language? |
| OQ-07 | When exactly is the AI "unsure" enough to hand over? |
| OQ-08 | Which actions must work offline first, and how does an offline ticket get its quoted number? |
| OQ-10 | Before going live: phone numbers in search addresses and hosting logs (Q43), the forwarded-address header (Q44), the BYPASSRLS check on the cloud project, and the final public address before labels are printed |
| OQ-11 | Which phone route (build ourselves, LiveKit Agents, or Vapi/Retell), and how do we get UAE numbers (foreign provider, local telecom partner, SIP trunk)? |
| OQ-12 | Should the assistant say it is an AI out loud at the start of a call (AS-06)? Proposed: yes |
| OQ-13 | Should a customer be able to approve while the ticket is on hold "waiting for customer" (Q130)? Today staff release the hold first |

## 15. Delivery status summary
| Milestone | Content | Status |
|---|---|---|
| M1 to M9 | Setup, auth, roles, schema, RLS, customers, tickets, photos, workflow, records, dashboard, search, QR, status page, PWA shell, hardening | Done |
| M10 to M13 | Redesign and branding; customisable businesses; UI polish; platform owner portal | Done |
| M14 to M24 | Commercial platform: branding and demo companies, multi-item intake, labels and scanning, board, estimates and handover, tracking and email, business types, plans and billing, voice readiness, reports, UX polish, hardening | Done |
| M25 | UX audit and fixes | Done |
| M26 to M29 | New shell, a dashboard per person, platform portal pages, page polish | Done |
| M30 to M32 | Email through Brevo, assistant chat, live web voice call | Done |
| M33 to M34 | Sign-in link for new admins; Basic, Standard, Premium and AI credits | Done |
| M35 | Client-ready look: Cue Zone name and logo, green palette, front page, pricing cards | Done |
| Fixes 2026-12-10 | Received email at intake, one email per step, estimate total in email, "Finished and collected", SMTP check on system status, sign-in link landing page | Done |
| Code location | On `main`, in step with `origin/main` | Not deployed |
| Next | Phone calls with an AI agent (needs a design and route choice, section 7.4) | Not started |

---

## 16. Not yet done

### 16.1 Planned features
| Item | Requirement | Hook already in the code |
|---|---|---|
| Phone calls with an AI agent | PC-01 to PC-05 | Agent API, keys, metering, `VoiceProvider`, call log |
| Provider webhooks for call events | PC-05 | `recordProviderCall` takes a finished call |
| SMS and WhatsApp | NO-04 | `NotificationChannel` stubs, per-channel log, consent fields |
| Offline work with sync | PWA-04, PWA-05 | Idempotency keys, ticket `version`, append-only records |
| Arabic right-to-left layout | PWA-06 | Strings in one file |
| Staff push notifications | NO-02 | Event subscribers |
| Update prompt for the installed app | PWA-07 | Versioned service worker cache |
| Label printer drivers (ZPL, ESC/POS) | QR-07 | `PrinterAdapter`, layouts in mm |
| Own web address per company | WL-10 | `slug`, `/w/{slug}`; map host to company in `src/proxy.ts` |
| Add, remove and reorder steps in the UI | WL-11 | Steps and transitions are data |
| Real payment gateway | BL-06 | `PaymentProvider` interface, ledger, invoices |

### 16.2 Known gaps
| Gap | Requirement |
|---|---|
| Custom field values cannot be edited after intake | WL-12 (Q57) |
| Item details cannot be changed after Repair starts | WL-12 (Q61) |
| Reactivate a deactivated user from a screen | AD-03 |
| Delete a company from the platform portal | PL-05 |
| Conversation transcripts and summaries not stored | AS-12, VA-09 |
| AI notice not spoken at the start of a call | AS-06 |
| No live handover to a person (callback only) | AS-13, VA-07 |
| Read-back of numbers and amounts, draft complaint tickets | VA-06, VA-10 |
| No separate `handover.check` permission (ticking uses `handover.record`) | SR-09 |

### 16.3 Left as designed (decisions, not gaps)
- Reception cannot assign technicians (Q30).
- A technician cannot start inspection from Intake (PLAN §7.2 row 1).
- Moving to a plan below the current staff count only warns (Q64).
- The customer cannot approve while the ticket is on hold (Q130).
- A company cannot change its own plan (Q142).
- Voice stays open while included minutes remain, even with zero credits (M34).

### 16.4 Not checked by hand yet
- The web voice call with a real microphone and speaker, and barge-in (talking over the assistant).
- Status emails to a real inbox through Brevo end to end.
- Printing on a real label printer, and the QR logo on printed labels.
- Camera scanning with a real camera; dragging on the board with a real mouse.
- Lighthouse score (Q50); installing in Chrome by hand.
- `docs/DEPLOYMENT.md` against a cloud project, and the BYPASSRLS check there.
- The full browser suite after the latest fixes; the latest CI result.

### 16.5 Before going live
- Turn on Gemini billing (Q133); consider Vertex AI if data must stay in a region.
- Verify a sending domain in Brevo (DKIM, SPF, DMARC) and set `SMTP_FROM` (Q132).
- Set real plan prices (seeded prices are placeholders).
- Q43 (phone numbers in addresses and logs), Q44 (`x-forwarded-for`), BYPASSRLS check on the cloud project.
- Final `APP_BASE_URL` before labels are printed; `otp_expiry` 86400 on the cloud project.
- For phone calls: check UAE rules and choose the route and number source (OQ-11).

Details and reasons for the deferred items: `docs/DEFERRED.md`.
