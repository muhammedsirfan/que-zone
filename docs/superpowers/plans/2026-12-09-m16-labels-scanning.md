# M16 Labels and scanning: implementation plan

> Executed natively (executing-plans). Spec: `docs/superpowers/specs/2026-12-09-commercial-platform-design.md` §3 (QR row), §6.4, §6.8 (`PrinterAdapter`), §8 (Scan, Print, label designer), §9 (Labels, Scan), §10 (M16), §17 (camera, browser print).

**Goal:** the QR on a sticker is for staff: it opens `/s/{token}`, which needs a sign-in and finds the ticket through RLS. Every item gets its own label ("Item 1 of 2"), printed in the browser or as a PDF at the exact size. Admins design labels with a live preview. Staff scan with the camera on `/scan` or with a USB scanner anywhere in the app.

## Global constraints
- CLAUDE.md golden rules. Strings in `STRINGS`; text naming an item uses `{item}`. No `console.*`.
- The scan token keeps the D16 format (existing token tests hold). Only the path changes, `/t/` to `/s/`.
- One geometry function (`src/shared/labels/geometry.ts`, millimetres from the top left) places the QR, logo and text lines. The HTML label, the designer preview and the PDF all use it, so the preview matches the PDF.
- New dependencies (approved in spec §16): `pdf-lib`, `jsqr`. Pinned and recorded in CLAUDE.md.

## Decisions (logged as PLAN Q77 to Q82)
- Q77: `/t/{token}` keeps accepting the scan token until M18 replaces it with the tracking token, so labels printed before M16 keep working for now. New labels print `/s/`.
- Q78: the PDF uses the built-in Helvetica font. Characters it cannot draw (Arabic, Hindi) print as `?`; embedding a font is deferred. The browser print path draws them.
- Q79: a signed-out scan goes to sign-in and comes back to the ticket (`/login?next=`, only same-site paths).
- Q80: a staff member who may not open the ticket (another business, or a technician's unassigned ticket) gets the same "not found here" page as for a switched-off tag.
- Q81: the default label size is the one new service types start with. Exactly one per business.
- Q82: the field list stays in the `fields` column; the business name on a label is the `business_name` field (no separate `showBusinessName`). The USB scanner listener acts only when the focus is not in a text field.

## Tasks
1. **Schema.** `label_presets.layout jsonb not null default '{}'`; `LABEL_FIELDS` gains `item_index`, `technician_name` (check constraint regenerated). `LabelLayoutSchema` (Zod, defaults): `qrPosition left|top|right`, `showLogo`, `border none|thin|thick`, `marginMm`, `bleedMm`, `fontScale`, `align left|center`.
2. **Geometry.** `labelGeometry(preset, layout, { lines, hasLogo })` → page size with bleed, QR box, logo box, text lines with font size, border rectangle. Text that does not fit is dropped.
3. **QR.** `getTagUrl` returns `/s/{token}`. `qr.resolveScan(actor, token)` decodes the token, then reads the ticket **through RLS** (`withActor`); null when unknown, revoked, tampered or not visible.
4. **Labels service.** `getLabelData` returns one label per live item (`item_index` "Item n of N", per-item summary and identifier, technician name, logo URL). `renderLabelPdf(actor, ticketId, { copies })` through `PrinterAdapter` (`BrowserPdfAdapter` only): pdf-lib, exact size plus bleed (TrimBox/BleedBox), QR drawn as vector squares from the `qrcode` matrix, logo from the `brand-assets` bucket only. `setDefaultPreset`. `upsertPreset` saves the layout.
5. **Pages.** `/s/[token]` (staff, redirects to the ticket or shows "not found here"); `/tickets/[id]/label` prints every item's label with the shared geometry; `/tickets/[id]/label/pdf` route; tag panel gets "Download PDF"; `/admin/label-presets` becomes the designer (all layout options, live preview, set default); `/scan` (camera with `BarcodeDetector` or `jsQR`, plus a focused input for USB scanners); `ScanListener` in the staff layout; "Scan" in the main menu; login `next`.
6. **Seed.** Demo companies get layouts that suit their sizes (50×50 top QR with logo, 100×75 left QR, 40×30 left QR small text).
7. **Tests.** Unit: geometry, layout schema, PDF page size and page count, `parseScan`, burst detector. Int `scan.int.test.ts`: `/s/` URL, same business resolves, other business and unassigned technician get null, revoked and tampered null; labels per item, layout saved, default preset, PDF pages. AT5 and `labels.int` updated for `/s/`; `qr.spec` e2e updated (run in M23).
8. **Verify and commit:** typecheck, lint, `pnpm test`, the new and changed int files, `db:reset && db:seed`, look at the screens; commit `feat(m16): …`.
