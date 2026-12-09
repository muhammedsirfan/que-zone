import type { LabelLayout } from '@/shared/schemas/labels';

/** Millimetres to PDF points (1 pt = 1/72 inch). */
export const MM_TO_PT = 72 / 25.4;

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface LabelLine {
  /** Top left of the line box. */
  x: number;
  y: number;
  width: number;
  /** Font size; the line box is `fontMm * LINE_HEIGHT` tall. */
  fontMm: number;
  bold: boolean;
}

export interface LabelGeometry {
  /** The whole printed page, bleed included. */
  page: { width: number; height: number };
  /** Where the label is cut. */
  trim: Box;
  border: (Box & { strokeMm: number }) | null;
  qr: { x: number; y: number; size: number };
  /** The box the logo is fitted into (keeping its shape), or null. */
  logo: Box | null;
  /** One per text line that fits, in order; text that does not fit is left off. */
  lines: LabelLine[];
  align: LabelLayout['align'];
}

export const LINE_HEIGHT = 1.2;
const GAP_MM = 1.5;
const STROKE_MM = { none: 0, thin: 0.2, thick: 0.6 } as const;
/** Smaller text is unreadable on a label. */
const MIN_FONT_MM = 1.6;

export interface LabelSize {
  widthMm: number;
  heightMm: number;
  qrSizeMm: number;
}

/**
 * Where everything goes on one label, in millimetres from the top left of the page. The browser label,
 * the designer preview and the PDF all draw from this, so they match.
 */
export function labelGeometry(
  size: LabelSize,
  layout: LabelLayout,
  content: { lines: number; logo: boolean },
): LabelGeometry {
  const { widthMm: w, heightMm: h } = size;
  const bleed = layout.bleedMm;
  const stroke = STROKE_MM[layout.border];
  // The margin may not eat the whole label.
  const margin = Math.min(layout.marginMm, w / 4, h / 4);
  const inner: Box = { x: bleed + margin, y: bleed + margin, width: w - 2 * margin, height: h - 2 * margin };
  const qrSize = Math.max(0, Math.min(size.qrSizeMm, inner.width, inner.height));

  let qr: LabelGeometry['qr'];
  let text: Box;
  if (layout.qrPosition === 'top') {
    qr = { x: inner.x + (inner.width - qrSize) / 2, y: inner.y, size: qrSize };
    const top = inner.y + qrSize + GAP_MM;
    text = { x: inner.x, y: top, width: inner.width, height: inner.y + inner.height - top };
  } else {
    const qrX = layout.qrPosition === 'left' ? inner.x : inner.x + inner.width - qrSize;
    qr = { x: qrX, y: inner.y + (inner.height - qrSize) / 2, size: qrSize };
    const width = inner.width - qrSize - GAP_MM;
    text = {
      x: layout.qrPosition === 'left' ? inner.x + qrSize + GAP_MM : inner.x,
      y: inner.y,
      width,
      height: inner.height,
    };
  }

  const fontMm = Math.min(4, Math.max(2, h / 11)) * layout.fontScale;
  const lineBox = (bold: boolean) => (bold ? fontMm * 1.15 : fontMm) * LINE_HEIGHT;
  const usable = text.width >= 4 && fontMm >= MIN_FONT_MM;

  let logo: Box | null = null;
  let cursor = text.y;
  const logoHeight = fontMm * 2;
  if (usable && content.logo && logoHeight <= text.height) {
    logo = { x: text.x, y: cursor, width: text.width, height: logoHeight };
    cursor += logoHeight + fontMm * 0.4;
  }

  // Lines are centred in the space when they all fit beside a side QR, as the old label did.
  const wanted = Array.from({ length: usable ? content.lines : 0 }, (_, i) => i === 0);
  const lines: LabelLine[] = [];
  let used = 0;
  for (const bold of wanted) {
    const height = lineBox(bold);
    if (cursor - text.y + used + height > text.height + 0.01) break;
    lines.push({ x: text.x, y: 0, width: text.width, fontMm: bold ? fontMm * 1.15 : fontMm, bold });
    used += height;
  }
  const blockStart = layout.qrPosition !== 'top' && !logo ? text.y + (text.height - used) / 2 : cursor;
  let y = blockStart;
  for (const line of lines) {
    line.y = y;
    y += line.fontMm * LINE_HEIGHT;
  }

  const inset = bleed + Math.min(margin / 2, 1);
  const border =
    stroke > 0
      ? {
          x: inset,
          y: inset,
          width: w - 2 * (inset - bleed),
          height: h - 2 * (inset - bleed),
          strokeMm: stroke,
        }
      : null;

  return {
    page: { width: w + 2 * bleed, height: h + 2 * bleed },
    trim: { x: bleed, y: bleed, width: w, height: h },
    border,
    qr,
    logo,
    lines,
    align: layout.align,
  };
}

/** Fits an image of the given shape into a box, keeping its shape; aligned like the text. */
export function fitImage(
  box: Box,
  imageWidth: number,
  imageHeight: number,
  align: LabelLayout['align'],
): Box {
  const scale = Math.min(box.width / imageWidth, box.height / imageHeight);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  const x = align === 'center' ? box.x + (box.width - width) / 2 : box.x;
  return { x, y: box.y + (box.height - height) / 2, width, height };
}
