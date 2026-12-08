# customers

**Purpose:** customer records. Phone numbers are stored in E.164 and are unique per business.

**Public functions:** `createCustomer`, `updateCustomer`, `getCustomer`, `findByPhone`, `searchCustomers`.
A customer's tickets come from `tickets.listTickets(actor, { customerId })` (avoids a module cycle).

**Tables owned:** `customers`.

**Events:** `customer.created`, `customer.updated`.
