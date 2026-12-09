# labels

**Purpose:** label sizes and what is printed on a ticket's label (PLAN §11).

**Public functions** (`index.ts`)

- `getLabelData(actor, ticketId)`: `label.print`. The facts, the QR code and the service type's label size.
  Throws `QZ_TAG_REVOKED` for a switched-off tag.
- `listPresets(actor)`.
- `upsertPreset(actor, input)`: `label_preset.manage`.
- `setServiceTypePreset(actor, { serviceTypeId, labelPresetId })`: `service_type.manage`.
- `HtmlPrintLabelRenderer.render(data, preset)`: one label for the browser's print dialog. Other renderers
  implement `LabelRenderer`.

**Tables owned:** `label_presets`. **Events:** `label_preset.updated`.
