# Live demo site

Site: <https://que-zone.vercel.app>. Every login below uses the same password: `SEED_DEFAULT_PASSWORD` in
`.env.cloud` (not written here). Built by `scripts/seed-demo.ts`; the walkthrough is in
[DEMO-SCRIPT.md](DEMO-SCRIPT.md), which was written for the local companies, so use the companies below in
its place.

## Super admin
`admin@cuezone.ubnhb` at `/login`. Lands on `/platform`: revenue, companies, billing, voice.

## Companies
Each company signs in at its own page, `/w/<slug>`, with its logo and colour.

| Company | Sign-in page | Trade | Tickets | Plan | Show it for |
|---|---|---|---|---|---|
| Laptop Service Centre | `/w/laptop-centre` | laptops | 81 | Premium, 250 AED AI credits | the main walkthrough, emails to a real inbox, assistant chat and call, voice history |
| QA Flow Test Repairs | `/w/qa-flow-test-repairs` | electronics (phones, laptops, TVs, consoles) | 30 | Premium, 14-day trial | a company made from the platform; trial |
| Falcon Auto Service | `/w/autocare` | car service (vehicle words, odometer, fuel) | 38 | Standard | a different trade, 100 × 75 mm windscreen label |

### Laptop Service Centre
| Sign in | Role |
|---|---|
| `sirfan.salam+laptopadmin@gmail.com` | Admin |
| `sirfan.salam+laptopmanager@gmail.com` | Manager |
| `sirfan.salam+laptopfrontdesk@gmail.com` | Reception |
| `sirfan.salam+laptoptechnician1@gmail.com` | Technician |
| `sirfan.salam+laptoptechnician2@gmail.com` | Technician |

Customers "Test Customer One" to "Five" have the email `sirfan.salam+lsc.customer1@gmail.com` to `…5@…`:
moving their tickets sends real status emails (with the tracking, chat and call links) to your inbox. Use
these five for any email or assistant demo. The other customers have made-up `@example.com` addresses.

### QA Flow Test Repairs
| Sign in | Role |
|---|---|
| `sirfan.salam+clientadmin@gmail.com` | Admin |
| `sirfan.salam+manager@gmail.com` | Manager |
| `sirfan.salam+frontdesk@gmail.com` | Reception |
| `sirfan.salam+technician@gmail.com` | Technician |

On the live site these use the demo password, not the passwords set on your own computer.

### Falcon Auto Service
`admin@`, `manager@`, `frontdesk@` (reception), `technician1@`, `technician2@` followed by `autocare.test`.

## Before the demo
- Open the site once a few minutes before: the first page after a quiet spell loads slowly.
- Sign in once with each login you plan to use.
- For the customer's view, open a ticket of a "Test Customer", copy its link from the tracking panel and
  open it in a private window.

## Rebuild
With the cloud variables set in the terminal (`.env.cloud`):
`pnpm exec tsx scripts/seed-demo.ts --step remove`, then `--step company --slug <slug>` for each company
(they can run at the same time; about a minute per ticket), then `--step finish`.
