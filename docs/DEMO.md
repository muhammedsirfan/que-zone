# Demo accounts

Run `pnpm db:seed` (it skips anything already seeded; `pnpm db:reset` first for a clean start). The
password for every account below is `SEED_DEFAULT_PASSWORD` from `.env.local`.

## Platform owner (no company, never sees tickets)
- `super@platform.test` signs in at `/login` and lands on `/platform`.

## Demo companies
Each company has its own sign-in page with its logo and colour: `/w/<slug>`. Every company has the
same five logins: `admin@`, `manager@`, `frontdesk@` (reception), `technician1@`, `technician2@`
followed by `<slug>.test`.

| Company | Slug | Trade | Label | Tickets | Show it for |
|---|---|---|---|---|---|
| Gulf Laptop Care | `laptops` | laptops and devices | 50 × 50 mm | 48 | the main walkthrough; every step and edge case |
| Falcon Auto Service | `autocare` | car service (vehicles words: mechanic, service) | 100 × 75 mm | 38 | a different trade, large labels, odometer and fuel fields |
| PhoneDoc Mobile Repair | `mobile` | phones and tablets | 40 × 30 mm | 38 | small labels; Voice plan with a low wallet balance (a 6-minute call blocks voice) |
| Coolfix Appliances | `coolfix` | home appliances | 60 × 40 mm | 13 | Starter plan, payment overdue; no activity for weeks |

Tickets are spread over the last six months (finished ones) and the last two weeks (open ones), with
tickets at every step, on hold (parts or customer), overdue, failed tests that went back to repair,
declined estimates, cancellations, returning customers, internal notes and notes the customer can read.

### Gulf Laptop Care people
| Sign in | Person | Role |
|---|---|---|
| `admin@laptops.test` | Hana Rahman | Admin |
| `manager@laptops.test` | Omar Farouk | Manager |
| `frontdesk@laptops.test` | Sara Thomas | Reception |
| `technician1@laptops.test` | Arjun Menon | Technician |
| `technician2@laptops.test` | Lina Haddad | Technician |

## Test-only companies
`demo`, `vehicles` and `other` are used by the automated browser tests. Do not demo them.

A 5-minute walkthrough using these companies is in [DEMO-SCRIPT.md](DEMO-SCRIPT.md).
