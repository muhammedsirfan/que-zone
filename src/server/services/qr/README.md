# qr

**Purpose:** the signed tag printed on a ticket's label, and what a customer sees when they scan it
(PLAN D16, D17, §11).

**Public functions** (`index.ts`)

- `getTagUrl(actor, ticketId)`: the address for the QR code, or null if switched off. `label.print` or
  `qr.manage`.
- `regenerateTag(actor, ticketId)`, `revokeTag(actor, ticketId)`: `qr.manage`.
- `resolveToken(token)`: public, `{ ticketId, businessId }` or null.
- `getPublicStatus(token)`: public, the `PublicTicketStatus` list of facts or null.

The token is `key id + ticket id + signature` (39 characters). The signature covers
`tickets.qr_token_version`, so raising the version switches every printed code off. To rotate keys, add a
new entry to `QR_SECRETS`, point `QR_ACTIVE_KID` at it, and keep the old entry while old labels are in use.

**Tables written:** `tickets.qr_token_version`, `qr_revoked_at`, `version` (only here).
**Events:** `qr.regenerated`, `qr.revoked`.
