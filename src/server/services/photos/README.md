# photos

**Purpose:** ticket photos. The browser compresses, asks for a signed upload URL, uploads, then confirms.

**Public functions:** `requestUpload`, `confirmUpload`, `listPhotos`, `getSignature`, `removePhoto`.
The intake signature is kind `signature`: PNG only, outside the photo limit and the photo list (PLAN Q76).
`removePhoto` needs `ticket.update` and only hides the row (PLAN Q74).

**Tables owned:** `ticket_photos`.

**Events:** `photo.added`, `photo.removed`.
