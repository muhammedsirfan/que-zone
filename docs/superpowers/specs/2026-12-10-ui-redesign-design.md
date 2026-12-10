# UI/UX redesign: grouped menus, a dashboard per role, a full super admin portal

Date: 2026-12-10. Status: draft for the user's approval. Branch: `m14-commercial` (or a new branch from it).

## 1. Why

The user, after M25: "the UI/UX of the overall system is not good, it's not friendly for users… they should not
have to search for where any option is… even super admin UI is very bad". They want:

- a proper super admin portal with a **left panel**, a dashboard and "all features expected from it";
- **a dashboard made for each person**: admin, manager, reception, technician;
- a modern, client-level interface that makes each person's daily journey easy.

What is wrong today (seen in screenshots of Gulf Laptop Care and the platform portal):

- The staff menu has six entries. Twelve more places (Reports, Callbacks, Billing, Voice, Users, Labels, Activity
  log, Settings…) are cards on one **Admin** page, mixing daily work (callbacks) with one-time setup.
- Every role gets the same dashboard. A technician sees shop totals; reception has no "ready for collection" list.
- Ticket rows stack three or four badges, so a row is four lines tall and only four tickets fit on a screen.
- The platform portal is a narrow page with a top bar of three links, no "you are here" marker, no companies list
  of its own, no billing or voice view across companies and no activity log, though the data exists.

## 2. Goals, non-goals, anti-goals

Goals

1. Every page a person may use is **in the menu**, grouped, one click away. Nothing is found only by searching.
2. Each person lands on a dashboard built around **their** next actions.
3. The super admin gets a complete portal: dashboard, companies, billing, voice, plans, business types, activity,
   system status.
4. One consistent look: the same page header, buttons, tables, status chips and empty states on every page, in
   light and dark.
5. Works on a phone (reception at the counter, a technician at the bench) as well as on a computer.

Non-goals

- No change to business rules, permissions, workflow, RLS or the database, except new **read** queries the
  new pages need.
- No "log in as this company" for the super admin: the platform never sees ticket data (M20 rule).
- No new component kit. Tailwind and the shadcn components already in `src/components/ui` stay.
- Customer-facing pages (`/t/…`, receipts, labels) keep their current design apart from shared tokens.

Anti-goals (a failure even if it works)

- A menu so long that it is a new place to hunt. Daily items stay at the top; setup sits in a folded group.
- Dashboards chosen by **role name**. The project forbids it; dashboards are chosen by what a person may do (§5).
- Breaking the 88 browser tests and the a11y checks without fixing them in the same milestone.

## 3. Constraints (from the project)

- Text only in `src/shared/strings/en.ts`; the business's own words (`{ticket}`, `{technician}`…) keep working.
- Permissions only through `can()` / `scopeOf()`; navigation is built from permissions (it already is).
- Controls at least 44 px; one DOM for phone and computer (restyle with CSS, never duplicate a ticket link).
- The company colour (`--brand-primary`) stays the staff accent; the platform uses its own neutral accent.
- Content security policy: inline styles allowed, scripts need the nonce (already handled by the layout).

## 4. Approaches considered

1. **Restyle only** (colours, spacing). Cheap, but the menu problem stays; it does not fix "they should not have to
   search". Rejected.
2. **New shell and role dashboards on the existing pages** (chosen, the builder's call since the user handed over
   the how). New grouped sidebar for staff and platform, a dashboard per role, the missing super admin pages, a
   shared page header and list style. Services, rules and tests stay.
3. **Full rebuild with a new UI kit.** Most freedom, but discards 25 milestones of tested screens. Rejected.

## 5. Design

### 5.1 Staff shell

Computer (≥ 1024 px): a left sidebar, 256 px, foldable to a 64 px icon rail (choice remembered in a cookie so the
server renders it right). Phone and tablet: a top bar (company, search, menu button) and a bottom bar with four
items for this person plus **More**, which opens the full menu in a sheet.

```
┌──────────────────────┬──────────────────────────────────────────────────────┐
│ [logo] Gulf Laptop   │ Tickets › GLC-000046                     [☾] [Hana ▾]│
│ [ + New ticket     ] │──────────────────────────────────────────────────────│
│ [ Search…   Ctrl K ] │  Page title                         [Primary action] │
│                      │  one line saying what this page is for               │
│ WORK                 │                                                      │
│  ⌂ Home              │                                                      │
│  ▤ Tickets        28 │                                                      │
│  ⌗ Scan              │                                                      │
│  ☎ Callbacks       2 │                                                      │
│ CUSTOMERS            │                                                      │
│  ☺ Customers         │                                                      │
│ INSIGHTS             │                                                      │
│  ▥ Reports           │                                                      │
│  ↺ Activity log      │                                                      │
│ SETTINGS           ▸ │  (folded; opens to: Business settings, Users,        │
│                      │   Billing, Steps, Service types, Extra questions,    │
│                      │   Label designs, Voice agent, Setup checklist)       │
│ ──────────────────── │                                                      │
│ (H) Hana · Admin  ⇥  │                                                      │
└──────────────────────┴──────────────────────────────────────────────────────┘
```

- Groups and items appear only when the person may use them (existing `scopeOf`/`can` checks and `adminPages`).
  A group with no items is not shown. Badges show live counts (open tickets, open callbacks).
- The Settings group opens by itself when the current page is inside it.
- `/admin` stays as a "Settings" overview page (the cards), reached from the group heading; nothing links only there.
- The top strip of the content area holds breadcrumbs on nested pages, the theme switch and the account menu
  (name, role, change password, sign out).
- Phone bottom bar, by what the person does most: front desk: Home, New ticket, Scan, Tickets; technician: Home
  (my jobs), Scan, Tickets, Customers; manager/admin: Home, Tickets, Reports, New ticket. All plus **More**.

### 5.2 Shared page pieces

- `PageHeader`: title, one-line description, primary action on the right, optional secondary actions, optional
  breadcrumbs. Every page uses it.
- `StatCard`: label, number, optional change or note, optional link ("4 overdue → view").
- `DataTable` look for every list: compact rows (52 px), sticky header, hover row, whole row is the link, empty
  state, paging at the bottom. Phones get the same DOM laid out as cards.
- Ticket row: **one status chip** (the most urgent of Overdue / Awaiting parts / On hold) plus small icons for the
  rest with text for screen readers, so a row is one or two lines, not four.
- Status chip colours: one palette shared by staff and platform (success, warning, danger, info, neutral).
- Light and dark checked; focus rings visible; motion only for opening and closing panels, and none when the
  system asks for reduced motion.

### 5.3 A dashboard for each person

One `/dashboard` route. The page picks **views** from permissions, never role names:

| View | Shown when | Default roles that get it |
|---|---|---|
| Front desk | `ticket.create` and no `report.read` | Reception |
| My jobs | `ticket.read` scope is `assigned` | Technician |
| Shop floor | `report.read` | Manager, Admin |
| Business health (added on top) | `billing.read` or `business.settings.manage` | Admin |

A business that changes its roles still gets sensible dashboards, because the choice follows permissions.

**Front desk** (reception):

```
Good morning, Sara                                   [+ New ticket] [⌗ Scan]
[ Find a customer by phone or name…                                    ]
┌ Taken in today 6 ┐┌ Ready to collect 4 ┐┌ Waiting approval 3 ┐┌ Call back 2 ┐
Ready for collection            (tickets at the handover step, oldest first)
Waiting for the customer's OK   (approval step, with days waiting)
Customers who asked for a call  (open callbacks, "Mark done")
```

**My jobs** (technician):

```
Your jobs, Arjun                                     [⌗ Scan a sticker]
┌ Mine open 7 ┐┌ Overdue 1 ┐┌ Waiting for parts 2 ┐┌ Done this week 9 ┐
Do next   (my tickets, overdue first, then by due date; each row shows its step
           and the one action that moves it: "Record inspection", "Start repair")
Waiting for parts / on hold
```

**Shop floor** (manager, admin):

```
Shop overview                                   [This week ▾] [+ New ticket]
┌ Open 28 ┐┌ Overdue 4 ┐┌ Done this week 12 ┐┌ Avg. turnaround 2.4 days ┐
Needs attention: overdue · not assigned · on hold too long
Workload by technician (bars)        Open tickets by step (bars, click to filter)
```

**Business health** (admin, above Shop floor): plan and trial days left, staff used of the limit, voice balance,
setup checklist progress; each links to its page. Hidden when nothing needs attention except the plan line.

Numbers come from existing services (`dashboardCounts`, `searchTickets`, `getReport`, `getEntitlements`,
`listOpenCallbacks`, `getOnboarding`). New read helpers may be added to those modules where a number is missing
(for example "taken in today", "done this week", "not assigned").

### 5.4 Super admin portal

Same shell as staff (§5.1) with the platform's own accent and the label "Platform".

```
PLATFORM
 ▦ Dashboard
 ▤ Companies        7
 ¤ Billing          1   (invoices due)
 ☎ Voice
CATALOGUE
 ◫ Plans
 ◧ Business types
SYSTEM
 ↺ Activity log
 ⚙ System status
──────────────
 super@… · sign out
```

- **Dashboard** `/platform`: stat cards (MRR, paying companies, trials ending in 7 days, payment due, suspended);
  MRR and new-company charts (existing); "Needs attention" list with the action for each (open company, mark
  paid, top up); newest companies; latest platform activity.
- **Companies** `/platform/companies`: a table: name and address name, business type, plan and status chip,
  staff used of limit, open tickets, tickets this month, voice balance, last activity. Search, filters (status,
  plan, business type), sort, 20 per page, **New company** button. (Today this list sits on the overview.)
- **Company** `/platform/companies/[id]`: header with status chip and actions (change plan, extend trial, suspend,
  reactivate, top up voice); tabs: Overview (counts, tickets per month), Subscription and invoices, Voice wallet
  and calls, Activity (platform activity for this company). Counts only, never ticket content.
- **Billing** `/platform/billing`: all invoices across companies; filters due / overdue / paid / period; mark
  paid; run billing now.
- **Voice** `/platform/voice`: each company's voice status, balance, calls and minutes this month, low-balance
  flags; top up.
- **Plans**, **Business types**: current pages restyled into the shell.
- **Activity log** `/platform/activity`: `platform_audit_log`, newest first, filter by company and action.
- **System status** `/platform/system`: read-only: email sending (SMTP set or log-only), app address
  (`APP_BASE_URL`), database reachable, app version. No secrets shown.
- **New company** `/platform/new`: the current form, restyled as steps (company, type and plan, first admin) with
  the temporary password shown once at the end (unchanged rule).

New read functions go in `services/platform` (all companies' invoices, voice summary, activity list); writes reuse
the existing billing and tenancy functions.

### 5.5 Other staff pages

Every staff page moves into the new shell and uses `PageHeader` and the list style. The ticket page keeps its
focus (step track and "Next step" box) and gets a right-hand column on wide screens for customer, items and
tag/labels, so printing labels is visible next to the next step. The intake form keeps its order; after "Create
ticket" the ticket page opens with a "Print labels" prompt at the top (the user asked for printing at intake).

## 5.6 Company UI template (user, 2026-12-10)

The user offered the company's own UI template (`C:/Users/Sirfan/Desktop/ui-template`, React 19, Tailwind 4, shadcn on `@base-ui/react`, made
for Laravel + Inertia) as a reference, "only if it is good and causes no problems". Taken as ideas, rebuilt with
this project's components:

- **Inset frame** (`AppSidebarLayout`, `AppSidebarHeader`): menu on a soft background, the page a rounded panel with a
  slim sticky top bar (fold the menu, search, theme). Done in M26.
- **Stat card** (`XStatCard`): small label, icon top right, optional trend ("+12% vs last week"), slight lift on
  hover and a short staggered fade-in, both off when the system asks for reduced motion (CSS, no `motion`). M27.
- **Tables** (`x/table`, `vendor/data-table`): toolbar with search, filter chips, sort by column, paging, an empty
  state. Server-side, without `@tanstack/react-table`. M28 (companies, invoices, voice).
- **Page and forms** (`XPage`, `x/form`): title and actions in the same place on every page; form sections, a
  sticky save bar and an error summary. M29.

Not taken: its component files (they sit on `@base-ui/react`; mixing it with Radix would mean two component bases and
break tested screens), the `motion`, `@tanstack/react-table` and Figtree font packages, its black primary colour
(each company keeps its own colour), and its touch-only 44 px rule (this project keeps 44 px everywhere).

## 6. Delivery (one milestone at a time, as in the commercial platform)

- **M26 Shell and look** (done 2026-12-10): tokens, staff sidebar (groups, fold, badges, phone bottom bar and More sheet), platform
  sidebar, `PageHeader`, `StatCard`, list and ticket row style, account menu, breadcrumbs. All pages placed in the
  new shell.
- **M27 Dashboards per person**: the four views in §5.3 and the read helpers they need.
- **M28 Super admin portal**: the pages in §5.4 and their read functions.
- **M29 Page polish and checks**: ticket page side column and the print-labels prompt after intake, intake and
  list pages, settings pages; full `pnpm check`, all browser tests, a11y, phone and tablet screenshots of every
  page in light and dark.

Each milestone: a short plan file, typecheck + lint + `pnpm test` + its new tests and the browser tests it
touches, a commit, CLAUDE.md status updated.

## 7. Left to the builder

Exact colours and spacing within the existing tokens; icon choices; which existing component each piece builds on;
the cookie name for the folded sidebar; how badges are fetched (in the layout, cached per request); the exact
phone bottom-bar items when a person fits none of the patterns in §5.1 (fall back to the first four menu items).

## 8. Calls made by the builder (for the user to check)

- The four dashboards are picked from permissions (project rule), not from role names.
- No "log in as company" for the super admin.
- `/admin` remains as the Settings overview page.
- After intake, the ticket page offers "Print labels" at the top rather than printing inside the intake form.
- The six seeded demo companies are kept; `pnpm db:clean-tests` removes test companies only.

Sources consulted: [Cloudscape side navigation](https://cloudscape.design/patterns/general/service-navigation/side-navigation/),
[SAP side navigation](https://www.sap.com/design-system/dna-design/ui-elements/side-navigation),
[SaaSFrame sidebar patterns](https://www.saasframe.io/patterns/sidebar-navigation),
[SaaS UI sidebar UX](https://www.saasui.design/blog/saas-sidebar-navigation-ux-patterns),
[Way RepairTech features by role](https://www.way.com/repairtech/features),
[Tekmetric repair workflow](https://www.tekmetric.com/blog-post/repair-tracking-software-workflow),
[Tekmetric service writers](https://www.tekmetric.com/post/improving-workflow-for-service-writers),
[IOTA SDK super admin](https://iota-uz.github.io/iota-sdk/superadmin),
[multi-tenant SaaS panels](https://skills.sh/peterbamuhigire/skills-web-dev/multi-tenant-saas-architecture).
