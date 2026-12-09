import type { LabelField } from '@/shared/domain/enums';

export interface LabelData {
  tagUrl: string;
  /** SVG markup made by the QR library from `tagUrl`. */
  qrSvg: string;
  /** Text for each printable field; null when the ticket has none. */
  values: Record<LabelField, string | null>;
}

export interface LabelPreset {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  qrSizeMm: number;
  fields: LabelField[];
}

/** Draws one label. A printer-specific renderer can be added without changing the callers (PLAN §11). */
export interface LabelRenderer {
  render(data: LabelData, preset: LabelPreset): React.ReactElement;
}

/** For the browser's print dialog: everything is measured in millimetres. */
export const HtmlPrintLabelRenderer: LabelRenderer = {
  render(data, preset) {
    const { widthMm, heightMm, qrSizeMm, fields } = preset;
    // Leave a margin where there is room for one, and size the text to the label.
    const padding = Math.min(1.5, (Math.min(widthMm, heightMm) - qrSizeMm) / 2);
    const text = Math.min(4, Math.max(2, heightMm / 11));
    return (
      <>
        <style>{`@page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }
.label { width: ${widthMm}mm; height: ${heightMm}mm; padding: ${padding}mm; font-size: ${text}mm; }
.label-qr, .label-qr svg { width: ${qrSizeMm}mm; height: ${qrSizeMm}mm; }`}</style>
        <div className="label">
          <div className="label-qr" dangerouslySetInnerHTML={{ __html: data.qrSvg }} />
          <div className="label-text">
            {fields.map((field) =>
              data.values[field] ? (
                <p key={field} data-field={field}>
                  {data.values[field]}
                </p>
              ) : null,
            )}
          </div>
        </div>
      </>
    );
  },
};
