# qr

**Purpose:** the signed tag printed on a ticket's label (PLAN D16, §11). Since M16 the QR is for staff:
it encodes `/s/{token}`, which needs a staff sign-in. The customer's link `/t/{token}` carries a separate
tracking token (signature over a `track:` prefix and `tickets.tracking_version`), so neither works as the
other (PLAN Q88).

**Public functions** (`index.ts`)

- `getTagUrl(actor, ticketId)`: the address for the QR code, or null if switched off. `label.print` or
  `qr.manage`.
- `regenerateTag(actor, ticketId)`, `revokeTag(actor, ticketId)`: `qr.manage`.
- `resolveScan(actor, token)`: staff, `{ ticketId }` or null. Reads the ticket through RLS, so another
  business's sticker or a ticket the person may not open answers null.
- `getTrackingUrl(actor, ticketId)`, `getTrackingQr(...)` (receipt), `trackingUrl(id, version)` (emails):
  the customer link, or null if switched off. `regenerateTracking`, `revokeTracking`: `qr.manage`.
- `resolveToken(token)`: public, tracking tokens only, `{ ticketId, businessId }` or null.
- `getPublicStatus(token)`: public, the `PublicTicketStatus` list of facts or null.

The token is `key id + ticket id + signature` (39 characters). The signature covers
`tickets.qr_token_version`, so raising the version switches every printed code off. To rotate keys, add a
new entry to `QR_SECRETS`, point `QR_ACTIVE_KID` at it, and keep the old entry while old labels are in use.

**Tables written:** `tickets.qr_token_version`, `qr_revoked_at`, `version` (only here).
**Events:** `qr.regenerated`, `qr.revoked`, `tracking.regenerated`, `tracking.revoked`.
