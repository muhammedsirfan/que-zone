import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib';
import { fitImage, labelGeometry, MM_TO_PT, type LabelSize } from '@/shared/labels/geometry';
import { QR_QUIET, qrMatrix } from '@/shared/labels/qr';
import type { LabelLayout } from '@/shared/schemas/labels';

export interface PdfLabel {
  /** The address in the QR code. */
  tagUrl: string;
  /** Text lines in print order; the first is bold. */
  lines: string[];
}

export interface PdfLabelSheet {
  title: string;
  size: LabelSize;
  layout: LabelLayout;
  labels: PdfLabel[];
  copies: number;
  logo: { bytes: Uint8Array; type: 'png' | 'jpg' } | null;
}

const BLACK = rgb(0, 0, 0);
/**
 * Where the baseline sits below the top of a line box, as a share of the font size: half the extra line
 * height (0.1) plus the font's ascent (about 0.83). Matches the browser label closely.
 */
const BASELINE = 0.93;

/**
 * The built-in fonts can draw Latin text only (PLAN Q78). Anything else becomes `?`, because pdf-lib
 * throws on a character it cannot encode.
 */
function drawable(font: PDFFont, text: string): string {
  let out = '';
  for (const char of text.replace(/\s+/g, ' ')) {
    try {
      font.widthOfTextAtSize(char, 1);
      out += char;
    } catch {
      out += '?';
    }
  }
  return out;
}

/** Shortens text with an ellipsis until it fits. */
function fit(font: PDFFont, text: string, size: number, width: number): string {
  if (font.widthOfTextAtSize(text, size) <= width) return text;
  let cut = text;
  while (cut.length > 0 && font.widthOfTextAtSize(`${cut}…`, size) > width) cut = cut.slice(0, -1);
  return cut ? `${cut}…` : '';
}

const hexToRgb = (hex: string) =>
  /^#[0-9a-f]{6}$/i.test(hex)
    ? rgb(...([1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as [number, number, number]))
    : BLACK;

interface QrDraw {
  url: string;
  x: number;
  top: number;
  size: number;
  pageHeight: number;
  color: string;
  logo: PDFImage | null;
}

/**
 * The QR as filled squares (one per run of dark modules in a row), so it stays sharp at any size. With a
 * logo the middle square is left white and the logo fitted into it (Q95), as `qrSvg` does.
 */
function drawQr(page: PDFPage, q: QrDraw) {
  const matrix = qrMatrix(q.url, { logo: q.logo !== null });
  const cell = q.size / (matrix.size + 2 * QR_QUIET);
  const color = hexToRgb(q.color);
  for (let row = 0; row < matrix.size; row++) {
    let col = 0;
    while (col < matrix.size) {
      if (!matrix.isDark(row, col)) {
        col++;
        continue;
      }
      const start = col;
      while (col < matrix.size && matrix.isDark(row, col)) col++;
      page.drawRectangle({
        x: (q.x + (start + QR_QUIET) * cell) * MM_TO_PT,
        y: (q.pageHeight - q.top - (row + QR_QUIET + 1) * cell) * MM_TO_PT,
        width: (col - start) * cell * MM_TO_PT,
        height: cell * MM_TO_PT,
        color,
      });
    }
  }
  if (q.logo && matrix.logoBox) {
    const inset = 0.5;
    const box = fitImage(
      {
        x: q.x + (matrix.logoBox.start + QR_QUIET + inset) * cell,
        y: q.top + (matrix.logoBox.start + QR_QUIET + inset) * cell,
        width: (matrix.logoBox.size - 2 * inset) * cell,
        height: (matrix.logoBox.size - 2 * inset) * cell,
      },
      q.logo.width,
      q.logo.height,
      'center',
    );
    page.drawImage(q.logo, {
      x: box.x * MM_TO_PT,
      y: (q.pageHeight - box.y - box.height) * MM_TO_PT,
      width: box.width * MM_TO_PT,
      height: box.height * MM_TO_PT,
    });
  }
}

/** One page per label copy, each exactly the label's size plus bleed. */
export async function buildLabelPdf(sheet: PdfLabelSheet): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(sheet.title);
  doc.setProducer('QUE ZONE');
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let logo: PDFImage | null = null;
  if (sheet.logo) {
    try {
      logo =
        sheet.logo.type === 'png'
          ? await doc.embedPng(sheet.logo.bytes)
          : await doc.embedJpg(sheet.logo.bytes);
    } catch {
      logo = null; // A damaged logo must not stop the labels.
    }
  }

  for (const label of sheet.labels) {
    const geometry = labelGeometry(sheet.size, sheet.layout, {
      lines: label.lines.length,
      logo: logo !== null && sheet.layout.showLogo,
    });
    const { page: size, trim } = geometry;
    for (let copy = 0; copy < sheet.copies; copy++) {
      const page = doc.addPage([size.width * MM_TO_PT, size.height * MM_TO_PT]);
      page.setBleedBox(0, 0, size.width * MM_TO_PT, size.height * MM_TO_PT);
      page.setTrimBox(trim.x * MM_TO_PT, trim.y * MM_TO_PT, trim.width * MM_TO_PT, trim.height * MM_TO_PT);

      if (geometry.qr.size > 0)
        drawQr(page, {
          url: label.tagUrl,
          x: geometry.qr.x,
          top: geometry.qr.y,
          size: geometry.qr.size,
          pageHeight: size.height,
          color: sheet.layout.qrColor,
          logo: sheet.layout.qrLogo ? logo : null,
        });

      if (logo && geometry.logo) {
        const box = fitImage(geometry.logo, logo.width, logo.height, geometry.align);
        page.drawImage(logo, {
          x: box.x * MM_TO_PT,
          y: (size.height - box.y - box.height) * MM_TO_PT,
          width: box.width * MM_TO_PT,
          height: box.height * MM_TO_PT,
        });
      }

      geometry.lines.forEach((line, index) => {
        const font = line.bold ? bold : regular;
        const points = line.fontMm * MM_TO_PT;
        const text = fit(font, drawable(font, label.lines[index]!), points, line.width * MM_TO_PT);
        if (!text) return;
        const width = font.widthOfTextAtSize(text, points) / MM_TO_PT;
        const x = geometry.align === 'center' ? line.x + (line.width - width) / 2 : line.x;
        const baseline = line.y + line.fontMm * BASELINE;
        page.drawText(text, {
          x: x * MM_TO_PT,
          y: (size.height - baseline) * MM_TO_PT,
          size: points,
          font,
          color: BLACK,
        });
      });

      if (geometry.border) {
        const { x, y, width, height, strokeMm } = geometry.border;
        page.drawRectangle({
          x: x * MM_TO_PT,
          y: (size.height - y - height) * MM_TO_PT,
          width: width * MM_TO_PT,
          height: height * MM_TO_PT,
          borderWidth: strokeMm * MM_TO_PT,
          borderColor: BLACK,
        });
      }
    }
  }
  return doc.save();
}
