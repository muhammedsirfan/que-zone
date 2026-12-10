# QUE ZONE: Software Requirements Specification

| | |
|---|---|
| Version | 1.1 (adds the commercial platform, M14 to M24) |
| Date | 2026-12-10 |
| Status | Draft for review by the project lead |
| Product | QUE ZONE, a configurable multi-tenant service-ticketing platform |
| Source of truth | `docs/PLAN.md` (design) and the code on branch `m14-commercial`; the commercial platform design `docs/superpowers/specs/2026-12-09-commercial-platform-design.md` |

**How to read this document.** Section 1 to 3 say what the product is and who uses it. Section 4 follows one repair from the front desk to handover, so the whole system can be seen in order. Sections 5 to 12 list the requirements by area. Every requirement has an ID, a priority, a status and a way to verify it.

**Status values.** *Built* means it works in the current code and has tests. *Partial* means part of it works; the gap is stated. *Planned* means agreed, not built. *Proposed* means a suggestion that needs approval.
**Priority.** Must, Should or Could.
**Verification.** Test (automated), Demo (shown to a reviewer) or Inspection (review of a document or setting).

---

## 1. Introduction

### 1.1 Purpose
This document says what QUE ZONE shall do, for whom, and how we will know it does it. It is written for the project lead and the three-person team.

### 1.2 Product in one paragraph
QUE ZONE lets a service business (laptop and electronics repair, car service, appliance repair, and similar) take an item in, track it through a fixed series of steps, and hand it back. Every item gets a QR tag. Staff scan the tag to open the ticket. The customer scans the same tag and sees a read-only status page. Many businesses use one installation, and each sees only its own data. Each business can carry its own name, logo, colour, words, service types, intake fields and step names. A platform owner creates businesses. Businesses pay by plan and staff band; the platform owner runs plans, trials, suspensions and voice wallets. Customers follow their repair on a tracking link and can approve an estimate. Everything an AI voice agent needs is built (agent API, keys, metering, simulator); the voice provider itself is the next phase.

### 1.3 Scope
**In scope, built:** staff sign-in and roles; customers; tickets and intake with photos; the workflow engine; inspection, estimate, approval, repair, testing and handover records; notes; hold; search and dashboard; audit and history; QR tags, labels and the customer status page; business settings, branding and customisation; platform owner portal; installable web app shell; several items per ticket; label designer and scanning; board, estimate lines with VAT, handover checklist, receipts; customer tracking page and emails; plans, billing and wallets; voice readiness; reports; command bar, welcome checklist and activity log.

**In scope, planned (phase 2):** customer web call with a real AI voice agent (English, Hindi, Arabic); SMS and WhatsApp; offline work with sync.

**Out of scope:** a real payment gateway (payments are simulated); customer login accounts; native mobile apps.

### 1.4 Definitions
| Term | Meaning |
|---|---|
| Business (tenant) | One service company using the product. |
| Platform owner | The product owner. Creates businesses. Cannot see any business's tickets. |
| Staff | People who work for a business: admin, manager, reception, technician. |
| Customer | A person who brings an item for service. Has no login in phase 1. |
| Ticket | The record of one item and one service request, with a number the customer can quote. |
| Service type | A kind of job a business offers (for example "Laptop repair"). It has its own steps, fields and label size. |
| Step (stage) | One point in the ticket's journey: Intake, Inspection, Estimate, Approval, Repair, Testing, Handover, Cancelled. |
| Transition | A move from one step to another, with rules about who may do it and what must exist first. |
| Guard | A check a transition needs to pass (for example "an estimate exists"). |
| Hold | A flag on a ticket that pauses it (waiting for parts or the customer). |
| Stage record | A saved form for a step: inspection, estimate, approval, repair entry, test result, handover. |
| Tag | The QR code on a ticket. |
| Label preset | A saved label size and set of fields for printing tags. |
| RLS | Row-level security: the database itself blocks one business from reading another's rows. |
| PWA | A website that can be installed like an app. |
| STT / TTS / LLM | Speech-to-text, text-to-speech, large language model (phase 2 voice agent). |

---

## 2. Overall description

### 2.1 System context
```mermaid
flowchart LR
  PO[Platform owner] -->|creates businesses| APP
  ST[Staff: admin, manager, reception, technician] -->|web app / installed PWA| APP
  CU[Customer] -->|scans QR: read-only status page| APP
  CU -.->|phase 2: web call| VA[AI voice agent]
  VA -.->|reads status, adds notes| APP
  APP[QUE ZONE app and services] --> DB[(Database with row-level security)]
  APP --> FS[(Private photo storage)]
  APP -.->|phase 2| MSG[Email / SMS / WhatsApp]
```
Dashed lines are planned, not built.

### 2.2 User classes
| Class | Needs | Sees |
|---|---|---|
| Platform owner | Create a business from a type, give its first admin a login | The business list only, never tickets |
| Admin | Run the business: staff, settings, branding, service types, steps, label sizes, plus everything below | Everything in their business |
| Manager | Run the floor: all tickets, assign technicians, approve, reopen | All tickets and customers; no settings or user admin |
| Reception | Take items in, talk to customers, record approval, hand over | All tickets and customers; no technical records |
| Technician | Inspect, estimate, repair, test | Only tickets assigned to them, and the customer contact on those |
| Customer | Know where the item is | One ticket's status through the QR tag, nothing else |
| AI voice agent (phase 2) | Answer verified callers from stored ticket data, add notes | Only the verified caller's ticket |

### 2.3 Constraints
- One web application, TypeScript, on Next.js, Supabase (Postgres, Auth, Storage) and Drizzle. Free tiers only for now; commercial hosting is decided later (R2, R3).
- Staff belong to exactly one business.
- Target market: GCC (default UAE, AED, Asia/Dubai); India also supported per business. Interface language is English; the voice agent adds Arabic and Hindi in phase 2.
- Team of three working with Claude Code.

### 2.4 Assumptions and dependencies
- The host sets the `x-forwarded-for` header correctly (rate limits depend on it).
- Phase 2 depends on third-party speech, language and email services, and for phone calls a telephony provider. None is chosen or tested.
- Each GCC country's rules on internet calling and call recording must be checked before voice launch.

---

## 3. Platform and white-labelling

### 3.1 Platform owner portal (`/platform`)
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| PL-01 | Let the platform owner create a business by choosing a type and entering the first admin's name and email | Must | Built | Test |
| PL-02 | Show a temporary password once at creation; the admin must change it at first sign-in | Must | Built | Test |
| PL-03 | List businesses with their admin and staff counts | Should | Built | Demo |
| PL-04 | Keep the platform owner's login free of any business membership, so it cannot read tickets | Must | Built | Test |
| PL-05 | Let the platform owner suspend a business, reset a password or delete a business | Could | Partial: suspend and reactivate built; password reset and delete not built | Demo |
| PL-06 | Send the first admin an email invite instead of a shown password | Should | Planned | Test |

### 3.2 Business types (templates)
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| BT-01 | Offer industry templates: electronics, vehicles, appliances, other | Must | Built | Test |
| BT-02 | Copy the template's roles, permissions, service types, steps, transitions, label sizes, intake fields and words into the new business once, at creation | Must | Built | Test |
| BT-03 | Let each business then diverge by editing its own copy; later template changes do not alter existing businesses | Must | Built | Test |

### 3.3 White-labelling and customisation
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| WL-01 | Show the business's name, logo and brand colour in the staff app, on labels and on the customer status page, from one source | Must | Built | Test |
| WL-02 | Accept only a brand colour dark enough for white text (4.5:1); refuse paler ones | Should | Built | Test |
| WL-03 | Let an admin set business contact details (phone, email, address, website) shown on the status page | Must | Built | Test |
| WL-04 | Let an admin choose what the status page shows (expected date, item summary) and turn the status page off | Should | Built | Test |
| WL-05 | Let a business rename four words (item, technician, repair, ticket; singular and plural) across staff screens, messages and the status page | Should | Built | Test |
| WL-06 | Let an admin add, rename and switch off service types (never delete; the last active one cannot be switched off) | Must | Built | Test |
| WL-07 | Let an admin define custom intake fields per service type (text, number, date, yes/no, choice), mark which show publicly, and switch them off | Should | Built | Test |
| WL-08 | Let an admin rename steps, the customer-facing step text and the move buttons; keys, order and rules never change | Should | Built | Test |
| WL-09 | Let an admin add and edit label sizes and choose one per service type | Must | Built | Test |
| WL-10 | Let a business use its own web address, own app icon and branded sign-in page | Could | Partial: branded sign-in `/w/{slug}`, logo and favicon built; own web address not built | Demo |
| WL-11 | Let an admin add, remove and reorder steps and build a form per step | Could | Planned | Demo |
| WL-12 | Let staff edit custom field values and item details after intake | Should | Partial: item details until Repair (Q61); custom field values not editable (Q57) | Test |


### 3.4 Plans, billing and the platform owner (M19, M20, M22)
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| BL-01 | Offer plans (Starter, Voice) with price bands by number of active staff, editable by the platform owner; bands may not overlap | Must | Built | Test |
| BL-02 | Give each business a subscription: trial, active, payment due, suspended; the owner can change plan, extend a trial, suspend and reactivate, each written to the company's audit log | Must | Built | Test |
| BL-03 | Refuse a new active staff member above the plan's band, with a message that says what to do | Must | Built | Test |
| BL-04 | Lock plan features (voice, report export) on plans that do not include them | Must | Built | Test |
| BL-05 | Keep a prepaid voice wallet with an append-only ledger, top-ups, per-minute charges, a low-balance warning and an automatic block at zero | Must | Built | Test |
| BL-06 | Produce invoices and mark them paid; payments go through a simulated provider | Should | Built (simulated) | Test |
| BL-07 | Show the platform owner revenue (MRR), growth, trials, payments due and companies needing attention, with counts only and no ticket or customer data | Must | Built | Test |
| BL-08 | Let the platform owner manage business types and the fields each type gives a new company | Should | Built | Test |
---

## 4. The end-to-end flow

This is the whole system in order. The IDs in brackets are the requirements that deliver each part.

1. **Set-up.** The platform owner creates a business from a type and hands the admin a temporary password (PL-01, PL-02). The admin signs in, changes the password, sets name, logo, colour, time zone, currency and ticket prefix (WL-01, ST-01), adds staff and gives each a role (US-02).
2. **Customise.** The admin adjusts service types, intake fields, step names, words and label sizes (WL-05 to WL-09).
3. **Intake.** Reception types the customer's phone. An existing customer is found, with earlier tickets; a new one is added. Reception picks the service type, describes the item and problem, sets priority and expected date, adds photos, and saves. The ticket gets a number such as `QZ-000123` and starts at Intake (CU-01, TK-01 to TK-08, PH-01).
4. **Tag.** The system prints a QR label sized for the service type. Staff stick it on the item (QR-01, QR-05).
5. **Assign.** An admin or manager assigns a technician (TK-09).
6. **Inspection.** The technician scans the tag, which opens the ticket. They record findings and photos and move it on (QR-03, SR-01, WF-01).
7. **Estimate.** The technician or manager enters an amount and notes (SR-02). A revised estimate is a new row; the latest counts.
8. **Approval.** Reception presents the estimate and records the customer's decision: approved, rejected, and who decided and when (SR-03). Approved goes to Repair. Rejected returns the item unrepaired. Changing the estimate later cancels the old approval.
9. **Repair.** The technician logs repair entries (SR-04). The ticket can be put **on hold** for parts or the customer, and released (WF-07).
10. **Testing.** The technician records pass or fail. Fail sends it back to Repair; pass moves it to Handover (SR-05, WF-03).
11. **Handover.** Reception records who collected the item and when. This closes the ticket as repaired or returned (SR-06, WF-05).
12. **Any time.** The customer scans the tag and sees the current step in plain words. Staff search and filter tickets and see the dashboard (QR-04, SD-01 to SD-05). Every change is in the ticket timeline and the audit log (AU-01 to AU-03).
13. **Exceptions.** A ticket can be cancelled from any open step. An admin or manager can reopen a closed or cancelled ticket with a reason (WF-06).
14. **Phase 2.** At ticket creation the customer receives a link, chooses English, Hindi or Arabic and talks to an AI agent that answers from the ticket's status and public notes. Unclear or sensitive calls go to a person (VA section).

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
  Handover --> [*]: handover recorded (closed)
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
| SEC-03 | Keep each business's data separate. The database blocks cross-business reads and writes even if application code is wrong | Must | Built | Test |
| SEC-04 | Give each business its own copy of roles and permissions, so a business can change who may do what | Should | Built | Test |
| SEC-05 | Have no public sign-up. Admins create staff with a temporary password shown once, changed at first sign-in | Must | Built | Test |
| SEC-06 | Stop an admin from deactivating or demoting themselves | Should | Built | Test |
| SEC-07 | Not expose app tables through the database's public API; the browser reaches data only through the server | Must | Built | Test |
| SEC-08 | Keep sign-in cookies httpOnly | Must | Built | Inspection |
| SEC-09 | Rate-limit sign-in, status pages and the API | Must | Built | Test |

### 5.2 Default permission matrix
A = all tickets/records, S = assigned tickets only, dash = none. Each business can change its own copy.

| Permission | Admin | Manager | Reception | Technician |
|---|---|---|---|---|
| Edit settings, branding, flags | A | | | |
| Manage users and roles | A | | | |
| Manage service types, label sizes, steps, fields | A | | | |
| Read audit log | A | A | | |
| View dashboard | A | A | A | S |
| View customers (list, search, detail) | A | A | A | S (contact of assigned tickets only) |
| Create and edit customers | A | A | A | |
| View tickets | A | A | A | S |
| Create and edit tickets | A | A | A | |
| Assign technician | A | A | | |
| Move a ticket between steps | A | A | A | S |
| Put on hold and release | A | A | A | S |
| Reopen a closed ticket | A | A | | |
| Record inspection, repair, test | A | A | | S |
| Create estimate | A | A | | S |
| Record approval, record handover | A | A | A | |
| Add notes, read internal notes, upload photos | A | A | A | S |
| Regenerate or switch off a QR tag, print labels | A | A | A | |

Individual moves between steps also depend on the role listed on that transition (section 6.2).

### 5.3 Who can do what, by person
- **Platform owner:** creates businesses only.
- **Admin:** everything in the business. Cannot be locked out by self-demotion.
- **Manager:** runs tickets end to end, assigns, approves, reopens, reads audit. No settings, no users.
- **Reception:** intake, customers, approval, handover, tags and labels. Cannot assign, cannot record technical work.
- **Technician:** own tickets only: inspect, estimate, repair, test, notes, photos, hold. No customer list.

---

## 6. Functional requirements

### 6.1 Customers
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| CU-01 | Find a customer by phone (normalised to E.164 using the business's country) and show their earlier tickets | Must | Built | Test |
| CU-02 | Keep one customer per phone number per business | Must | Built | Test |
| CU-03 | Record name, phone, email, preferred language (English, Arabic, Hindi) and recording consent | Must | Built | Test |
| CU-04 | Let reception, manager and admin search, view and edit customers | Must | Built | Test |

### 6.2 Tickets and intake
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| TK-01 | Create a ticket from the intake form: customer, service type, item, problem, priority, expected date | Must | Built | Test |
| TK-02 | Number tickets per business: prefix (default `QZ`), dash, six-digit sequence that never resets | Must | Built | Test |
| TK-03 | Allow the prefix to change only before the first ticket exists | Should | Built | Test |
| TK-04 | Require customer name, phone, service type and problem | Must | Built | Test |
| TK-05 | Record item type, brand, model and identifier (serial or plate) | Must | Built | Test |
| TK-06 | Support priority low, normal, high, urgent (display only, no deadlines logic) | Should | Built | Test |
| TK-07 | Hold the expected date as a date in the business time zone and define overdue as before today and not closed | Should | Built | Test |
| TK-08 | Store custom intake fields defined for the service type | Should | Built | Test |
| TK-09 | Let admin and manager assign and unassign a technician; offer only members who can record repairs; others create tickets unassigned | Must | Built | Test |
| TK-10 | Fix a ticket's service type after intake | Must | Built | Test |
| TK-11 | Keep a version number that rises on each change and protects against two people editing at once | Must | Built | Test |

### 6.3 Photos
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| PH-01 | Attach photos to a ticket (kinds: intake, inspection, repair, handover, other) | Must | Built | Test |
| PH-02 | Accept JPEG, PNG, WebP up to 10 MB, compressed in the browser to 1600 px, at most 20 per ticket | Must | Built | Test |
| PH-03 | Upload straight to private storage with a signed upload token, then confirm size and type on the server | Must | Built | Test |
| PH-04 | Show photos only through short-lived signed links, for people with access to the ticket | Must | Built | Test |
| PH-05 | Remove a photo | Should | Planned | Test |

### 6.4 Workflow engine
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| WF-01 | Move tickets through the default steps: Intake, Inspection, Estimate, Approval, Repair, Testing, Handover, plus Cancelled | Must | Built | Test |
| WF-02 | Keep steps and transitions as data per business and service type, so changing them changes behaviour without code | Must | Built | Test |
| WF-03 | Apply the default transitions: forward moves, Approval to Handover when rejected, Testing back to Repair when failed, cancel from any open step | Must | Built | Test |
| WF-04 | Check guards on a move: technician assigned, inspection recorded, estimate exists, approval decision, repair recorded, latest test result, handover recorded; unknown guards fail closed | Must | Built | Test |
| WF-05 | Close a ticket only when the handover is recorded; set the resolution (repaired, returned unrepaired, cancelled) | Must | Built | Test |
| WF-06 | Let only admin and manager reopen: Handover to Inspection, Cancelled to Intake, reason required, clears closed state | Must | Built | Test |
| WF-07 | Support hold (waiting for parts, waiting for customer, other) on steps that allow it; a held ticket cannot move except to cancel | Must | Built | Test |
| WF-08 | Make each move one atomic action that refuses stale moves, repeats safely with an idempotency key, and writes history, audit and an event | Must | Built | Test |
| WF-09 | Show on a ticket only the moves the person's role can ever take; moves blocked for now show greyed with what is missing | Should | Built | Test |
| WF-10 | Let only the workflow module change step, hold, resolution or closed state; a database trigger and an architecture test enforce this | Must | Built | Test |
| WF-11 | Validate every business's workflow data (reachable steps, one start, valid guards and roles) with a check command | Should | Built | Test |

### 6.5 Stage records
All records are append-only. A correction is a new row pointing at the old one; earlier versions stay visible.

| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| SR-01 | Record inspection findings | Must | Built | Test |
| SR-02 | Record an estimate: amount in minor units, currency, notes; revisions create new rows | Must | Built | Test |
| SR-03 | Record the approval decision on a specific estimate with who decided and when, and optionally move the ticket in the same action | Must | Built | Test |
| SR-04 | Record repair entries, each its own record | Must | Built | Test |
| SR-05 | Record test results (passed or failed) with notes | Must | Built | Test |
| SR-06 | Record handover: collected-by name, time (default now), notes | Must | Built | Test |
| SR-07 | Accept a record only on an open ticket at that record's step | Must | Built | Test |
| SR-08 | Make an old approval stop counting when the estimate changes | Must | Built | Test |

### 6.6 Notes
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| NT-01 | Add notes, internal or shared | Must | Built | Test |
| NT-02 | Hide internal notes from people without permission, from the status page, and from the AI voice agent's replies | Must | Built | Test |
| NT-03 | Let only the author correct a note, keeping the original | Should | Built | Test |

### 6.7 Search and dashboard
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| SD-01 | Search tickets by number or phone (four or more digits matches phones ending in them) | Must | Built | Test |
| SD-02 | Filter by step, technician, date range, on hold, overdue and open only | Must | Built | Test |
| SD-03 | Page results by ticket number | Should | Built | Test |
| SD-04 | Show dashboard counts of open tickets per step, assigned to me, on hold and overdue, each linking to the matching list | Should | Built | Demo |
| SD-05 | Show a Home list of what needs doing now: overdue, then on hold, then assigned to me, five of each | Should | Built | Demo |
| SD-06 | Limit counts and lists to the person's scope (technicians see their own) | Must | Built | Test |
| SD-07 | Provide reports from history, with CSV and PDF export | Could | Built (`/reports`) | Test |

### 6.8 QR tags, labels and customer status page
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| QR-01 | Give every ticket a signed QR token (39 characters); the sticker carries the staff address `/s/<token>`; the customer gets a separate tracking link `/t/<token>` that the sticker cannot open; secrets live outside the database and can rotate | Must | Built | Test |
| QR-02 | Let staff regenerate a tag (old codes stay dead) or switch it off | Must | Built | Test |
| QR-03 | When a signed-in staff member of the same business with access opens the tag, send them to the ticket | Must | Built | Test |
| QR-04 | For anyone else show a read-only status page: ticket number, item summary (no serial or plate), customer-facing step, on-hold with generic reason, expected date, closed state, business name, logo and contact. Never prices, notes, photos or customer data | Must | Built | Test |
| QR-05 | Print one label per item ("Item n of N") as an exact-size PDF; choose design, size and copies at print time; design labels with a live preview; changing the size changes the printout | Must | Built | Test |
| QR-08 | Scan a sticker with the camera or a USB scanner from any staff page and open the ticket | Must | Built | Test |
| QR-09 | Customer tracking page: timeline, public notes, current estimate, approve or decline, ask for a call back | Must | Built | Test |
| QR-06 | Show the same response for unknown, switched-off and malformed tags, limit to 30 per minute per address, mark the page noindex and no-referrer | Must | Built | Test |
| QR-07 | Support label printers (ZPL, ESC/POS) | Could | Planned | Demo |

### 6.9 Audit, events and history
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| AU-01 | Keep an append-only audit log of who changed what and when, without raw phone or email | Must | Built | Test |
| AU-02 | Show a ticket timeline merging history, notes, records and photos | Must | Built | Demo |
| AU-03 | Record domain events in the same transaction as the change, so none are lost, and deliver them to subscribers after commit | Must | Built | Test |
| AU-04 | Add a screen for the audit log | Should | Built (`/admin/audit`) | Demo |

### 6.10 Admin
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| AD-01 | Admin area for users: list, create, change role, deactivate | Must | Built | Test |
| AD-02 | Admin area for settings, branding, service types, intake fields, steps, words, label sizes | Must | Built | Test |
| ST-01 | Settings: business name, time zone, currency, default country, ticket prefix, contact, photo limits, status page options | Must | Built | Test |
| AD-03 | Reactivate a deactivated user from a screen | Should | Planned | Test |

### 6.11 Notifications
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| NO-01 | Send the customer a message when a ticket is created or its step changes, by email, SMS or WhatsApp, with consent per channel | Should | Partial: email built (created, step changed, estimate ready, ready for pickup, tracking link; each can be switched off); SMS and WhatsApp are stubs | Test |
| NO-02 | Send staff push notifications for new assignments and step changes | Could | Planned | Test |
| NO-03 | Log every message sent, without raw contact details | Must | Built | Test |

### 6.12 Installable app and offline
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| PWA-01 | Be installable on phone and desktop with its own icon | Must | Built | Test |
| PWA-02 | Open an offline page and cache static files only; never cache ticket or personal data | Must | Built | Inspection |
| PWA-03 | Adapt to phone, tablet and computer (sidebar on computers, tab bar on phones) with touch targets of 44 px or more | Must | Built | Test |
| PWA-04 | Let staff view, create and update tickets offline and sync later, using an outbox with idempotency keys, flagging conflicts instead of overwriting | Must | Planned | Test |
| PWA-05 | Show online or offline state and what is waiting to sync | Should | Planned | Demo |
| PWA-06 | Right-to-left layout for Arabic | Should | Planned | Test |
| PWA-07 | Prompt to update when a new version is ready | Could | Planned | Test |

---

## 7. Voice AI agent (phase 2, planned)

**Built in M21 (voice readiness):** voice settings per business (languages, greeting, hours), hashed API keys shown once, an agent API (`/api/v1/agent/*`) for config, lookup (the caller's phone must match the ticket's customer), notes and call-back requests, call start and end with per-started-minute metering into the voice wallet, a simulator, a call log and a call-back queue. The customer's web-call page is a placeholder. The real speech provider is not connected. VA-04 (phone match part), VA-08, VA-14 and VA-16 are covered by this; the rest stay planned.

The conversation itself is not built and not yet designed to the level the other sections are. The first slice is a **web call** from a link; phone calls come after (Q-03). Requirements below are carried over from v0.2, rewritten against the real system, and need the lead's review.

**Flow:** at ticket creation the customer gets an email link tied to that ticket, picks a language, hears that they are speaking to an AI, is verified, and asks about the item. The agent answers only from stored data, saves notes and a transcript, and hands over or logs a callback when unsure.

| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| VA-01 | Hold a live voice conversation about a ticket in Arabic, Hindi and English | Must | Planned | Demo |
| VA-02 | Let the customer choose the language before the call and change it during | Must | Planned | Test |
| VA-03 | Say at the start that the caller is speaking with an AI | Must | Planned | Test |
| VA-04 | Verify identity before sharing details: the caller's phone matches the customer **and** the caller states the ticket number; caller ID alone is not enough | Must | Planned | Test |
| VA-05 | Answer step, expected date and business information using the same data as the status page; never invent prices or dates; never use internal notes | Must | Planned | Test |
| VA-06 | Repeat back ticket numbers, dates and amounts to confirm | Must | Planned | Test |
| VA-07 | Let the customer ask for a person at any time; hand over for complaints, price disputes and safety issues | Must | Planned | Test |
| VA-08 | Log a callback request with a summary when no staff are available or the AI is unsure | Must | Planned | Test |
| VA-09 | Save an English summary, the original-language transcript, language, duration, outcome and follow-up; AI notes are internal until staff publish them | Must | Planned | Test |
| VA-10 | Record a new complaint only as a draft ticket for staff to confirm | Must | Planned | Test |
| VA-11 | Make call links expire and open one ticket only | Must | Planned | Test |
| VA-12 | Ask for consent before recording and follow each country's data rules | Must | Planned | Inspection |
| VA-13 | Start replies within about 1.5 seconds and stop speaking when interrupted | Must | Planned | Test |
| VA-14 | Keep ticketing working if the AI service fails | Must | Planned | Test |
| VA-15 | Allow speech, language and voice models to be swapped | Should | Planned | Demo |
| VA-16 | Track minutes and cost per call and per business; let admins set greeting, hours and handover contact | Should | Planned | Demo |
| VA-17 | Offer text chat when a call cannot connect; set the calling method per country | Should | Planned | Test |

**Already prepared in the code:** an `agent` actor kind, `author_type = ai` on notes, customer language and consent fields, and an API pattern under `/api/v1`. The design adds an agent key table (hashed, tied to a role) and a calls table.

**Proposed stack (not approved, not tested):** LiveKit Agents, Deepgram Nova-3 speech-to-text, Gemini Flash, Cartesia or Rime text-to-speech chosen by Arabic and Hindi tests. Cost quoted in v0.1 was about ₹4.50 per minute; the monthly table in v0.2 did not add up and prices were not re-checked. Treat all figures as unconfirmed.

---

## 8. Data model

Every table has `business_id` and row-level security, except three global ones: `businesses`, `permissions` and `rate_limit_buckets`. Child rows point to their parent by `(id, business_id)`, so a row can never reference another business. Money is stored as minor units plus currency. Times are UTC. Phones are E.164.

| Area | Records |
|---|---|
| Tenancy | businesses (settings, branding, flags, words), business counters, memberships |
| Access | permissions (global), roles, role permissions, member roles |
| Customers | customers (name, phone, email, language, consent) |
| Tickets | tickets (number, customer, service type, step, item fields, priority, expected date, technician, hold, resolution, closed time, QR version, custom fields, version), ticket photos |
| Configuration | service types, custom field definitions, workflow stages, workflow transitions, label presets |
| History | ticket history, notes, audit log, events |
| Stage records | inspections, estimates, approvals, repair entries, test results, handovers |
| Messaging | notification log |
| Protection | rate limit buckets |

Append-only tables (updates and deletes blocked): notes, ticket history, audit log, and every stage record.

---

## 9. External interfaces
| Interface | Purpose | Status |
|---|---|---|
| Browser (camera for QR scanning, file picker for photos) | Staff app, status page | Built |
| Supabase Auth | Staff sign-in, admin API for creating users | Built |
| Supabase Storage | Private photo bucket | Built |
| Printer (browser print dialog) | Labels at exact mm size | Built |
| REST API `/api/v1` | Tickets and search, for the app and future agent | Partial |
| Email, SMS, WhatsApp provider | Customer links and notifications | Planned |
| Voice stack (speech, language model, telephony) | Phase 2 | Planned |

---

## 10. Non-functional requirements
| ID | The system shall | Priority | Status | Verify |
|---|---|---|---|---|
| NFR-01 | Use HTTPS only, with a strict content security policy using a per-request nonce, and other standard security headers | Must | Built | Inspection |
| NFR-02 | Validate every input on client and server with the same schemas | Must | Built | Test |
| NFR-03 | Never log, audit or emit a raw phone or email | Must | Built | Test |
| NFR-04 | Rate limit: status page 30 per minute per address; sign-in 10 per minute per address and 5 per minute per email; API 120 per minute per user | Must | Built | Test |
| NFR-05 | Meet accessibility basics: semantic HTML, labelled inputs, visible focus, 44 px targets, AA contrast | Must | Built | Test |
| NFR-06 | Reach Lighthouse mobile performance of 80 on the ticket list and status page | Should | Not yet measured | Test |
| NFR-07 | Keep all user-facing text in one strings file, ready for translation | Must | Built | Inspection |
| NFR-08 | Keep business logic in service modules that the UI and any future API both call | Must | Built | Test |
| NFR-09 | Show times in the business time zone and store them in UTC | Must | Built | Test |
| NFR-10 | Provide a health check endpoint | Should | Built | Test |
| NFR-11 | Run automated unit, integration, acceptance, architecture and browser tests, and in CI | Must | Built locally; CI not yet run | Test |
| NFR-12 | Be deployable on any host, not tied to one provider | Should | Built | Inspection |

---

## 11. Acceptance criteria
| ID | The release is accepted when | Checks |
|---|---|---|
| AC-01 | One ticket passes all seven steps with full history, and illegal jumps are refused | WF-01 to WF-08 |
| AC-02 | A rejected estimate ends correctly, and a failed test returns to Repair | WF-03, SR-03, SR-05 |
| AC-03 | Each role can do only what section 5.2 allows; technicians see only assigned tickets | SEC-01, SEC-02 |
| AC-04 | Business A cannot reach business B's data through the app, the API, storage or the database | SEC-03, SEC-07 |
| AC-05 | A QR opens the right ticket, a switched-off tag stops working, and the status page never shows internal notes | QR-01 to QR-06, NT-02 |
| AC-06 | Changing the label size changes the printed size | QR-05, WL-09 |
| AC-07 | Changing a transition in the database changes behaviour with no code change | WF-02 |
| AC-08 | The platform owner can create a business and its admin, and cannot see its tickets | PL-01 to PL-04 |
| AC-09 | A business's name, logo, colour and words appear on the staff app, labels and status page | WL-01, WL-05 |
| AC-10 (phase 2) | A caller who fails verification hears no ticket details; no call contains an invented price or date; at least 8 in 10 pilot calls are handled correctly | VA-04, VA-05 |
| AC-11 (phase 2) | A ticket created offline syncs with no loss and no duplicate | PWA-04 |

Automated tests exist for AC-01 to AC-09. Current record (M24, 2026-12-10): 161 unit and architecture tests, 354 integration and acceptance tests, 88 browser tests passing on desktop and phone in one run (2 skipped by design).

---

## 12. Out of scope
A real payment gateway (billing, invoices and wallets are built with simulated payments); customer login accounts; native apps; a form builder; adding or removing steps in the UI; deleting data from the UI (soft delete only; retention policy later).

## 13. Risks
| ID | Risk | Response |
|---|---|---|
| R-01 | A database query outside the access wrapper bypasses row-level security | Import restriction plus an architecture test; tenancy tests run through the real path |
| R-02 | Free hosting tiers may not allow commercial use | Host-neutral code; alternatives listed in the deployment guide |
| R-03 | Free database limits and pausing | Photo compression; health check; upgrade triggers noted |
| R-04 | Library upgrades break the build | Versions pinned; no upgrades without approval |
| R-05 | Small QR labels hard to scan | Short token, error correction, minimum size warning |
| R-06 | QR secret leaks or is rotated | Key id in the token, several secrets accepted, rotation steps documented |
| R-07 | Personal data leaks into logs | Redaction, audit masking, ids-only events, a log capture test |
| R-08 | Workflow data edited into an invalid graph | Check command and test; guards fail closed |
| R-09 | Gulf Arabic and mixed Hindi-English speech recognised poorly (phase 2) | Test early with native speakers |
| R-10 | Internet-calling and recording rules, especially UAE (phase 2) | Local legal advice before launch |
| R-11 | Phone number approvals take time (phase 2) | Web call first |
| R-12 | Offline sync conflicts (phase 2) | Flag for review; test on several devices |

## 14. Open questions
Decisions already made are recorded in `docs/PLAN.md` section 16 (Q1 to Q60). Still open for the lead:

| ID | Question |
|---|---|
| OQ-01 | Which GCC country launches first? |
| OQ-02 | Is a phone call needed in the first voice release, or can web call come first? (Proposed: web call first) |
| OQ-03 | Which email provider sends the customer's call link and notifications? |
| OQ-04 | How long are recordings and transcripts kept, and where? |
| OQ-05 | What is the running-cost target, per call or per month? |
| OQ-06 | What counts as a call "handled correctly", and is 8 in 10 measured in total or per language? |
| OQ-07 | When exactly is the AI "unsure" enough to hand over? |
| OQ-08 | Which actions must work offline first, and how does an offline ticket get its quoted number? |
| OQ-09 | Product name spelling: QUE ZONE or CUE ZONE? (the code and screens use QUE ZONE) |
| OQ-10 | Before going live: phone numbers in search addresses and hosting logs (Q43), the forwarded-address header (Q44), the database role check on the cloud project, and the final public address before labels are printed |

## 15. Delivery status summary
| Milestone | Content | Status |
|---|---|---|
| M1 to M2 | Setup, auth, roles, schema, row-level security, seed | Done |
| M3 to M4 | Customers, tickets, intake, photos, audit, workflow engine | Done |
| M5 to M6 | Inspection, estimate, approval, repair, testing, handover | Done |
| M7 to M8 | Dashboard, search, QR tags, labels, status page | Done |
| M9 | Installable app shell, hardening, deployment guide | Done |
| M10 to M11 | Staff app redesign and branding; generic, customisable businesses | Done |
| M12-ui to M13 | UI polish; platform owner portal and demo business | Done |
| M14 to M24 | Commercial platform: branding and demo companies, multi-item intake, labels and scanning, board, estimates and handover, tracking and email, business types, plans and billing, voice readiness, reports, UX polish, hand-over | Done on branch `m14-commercial`, not merged, nothing deployed |
| Next | A real AI voice provider behind the built agent API (needs design approval) | Not started |
| Later | SMS and WhatsApp, offline sync, customer login, label printer drivers, a payment gateway | See `docs/DEFERRED.md` |

Not yet verified: Lighthouse score, installing in Chrome by hand, printing on a real label printer, the camera scan with a real camera, the deployment guide against a cloud project, and a CI run.
