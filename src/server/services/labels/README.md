# labels

**Purpose:** label designs and what is printed on a ticket's labels (PLAN §11, spec §6.4, §9 Labels).

**Public functions** (`index.ts`)

- `getLabelData(actor, ticketId)`: `label.print`. One label per live item ("Item n of N", that item's
  summary and identifier), the ticket's QR (the staff `/s/` address), the service type's label and the logo
  address when the layout shows it. Throws `QZ_TAG_REVOKED` for a switched-off tag.
- `renderLabelPdf(actor, ticketId, { copies })`: the same labels as a PDF at the exact size plus bleed,
  through a `PrinterAdapter` (only `BrowserPdfAdapter` exists). Text the PDF font cannot draw prints as `?`
  (PLAN Q78); the logo is read only from the `brand-assets` bucket.
- `listPresets(actor)`, `upsertPreset(actor, input)` (with `layout`), `setDefaultPreset(actor, id)`,
  `getDesignerSample(actor)`: `label_preset.manage`.
- `setServiceTypePreset(actor, { serviceTypeId, labelPresetId })`: `service_type.manage`.

**Layout.** `label_presets.layout` holds `LabelLayoutSchema` (`src/shared/schemas/labels.ts`); `{}` reads as
the defaults. `labelGeometry` (`src/shared/labels/geometry.ts`) places the QR, logo and lines in millimetres;
the browser label (`components/app/label-view.tsx`), the designer preview and `pdf.ts` all draw from it.

**Tables owned:** `label_presets` (one default per business, a unique index). **Events:**
`label_preset.updated`.
