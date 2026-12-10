# platform

What the platform owner sees about companies (spec §8 Super Admin): MRR, counts, per-company tickets this
month and open, staff, last activity, plan, wallet and warnings. **Aggregates only**: no customer, ticket text,
item or note column is ever selected (privacy test in `tests/integration/billing.int.test.ts`). Writes about
plans and subscriptions live in `services/billing`; business types in `services/tenancy`.
