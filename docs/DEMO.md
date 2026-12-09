# Demo accounts

Run `pnpm db:seed` (it skips anything already seeded). The password for every account below is
`SEED_DEFAULT_PASSWORD` from `.env.local`.

## Platform owner (no business, never sees tickets)
- `super@platform.test` signs in at the normal login page and lands on `/platform`.
  Create a business there: choose the type, enter the admin's name and email, and hand over the
  temporary password shown once.

## Gulf Laptop Care (`laptops`, electronics, 32 tickets at every step)
| Sign in | Person | Role | What to show |
|---|---|---|---|
| `admin@laptops.test` | Hana Rahman | Admin | everything, plus the Admin area |
| `manager@laptops.test` | Omar Farouk | Manager | all tickets, assigns technicians, approves |
| `frontdesk@laptops.test` | Sara Thomas | Reception | creates tickets, sends for approval, hands over |
| `technician1@laptops.test` | Arjun Menon | Technician | only his own tickets |
| `technician2@laptops.test` | Lina Haddad | Technician | only her own tickets, 3 on hold |

The tickets include new, inspecting, estimating, waiting for approval, repairing, testing, ready to
collect, collected, declined, cancelled, on hold (parts or customer), overdue, a failed test that went
back to repair, and a returning customer.
