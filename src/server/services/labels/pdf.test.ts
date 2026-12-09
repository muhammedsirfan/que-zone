import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { MM_TO_PT } from '@/shared/labels/geometry';
import { DEFAULT_LABEL_LAYOUT } from '@/shared/schemas/labels';
import { buildLabelPdf } from './pdf';

const URL = 'http://localhost:3000/s/aAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
const sheet = {
  title: 'QZ-000001',
  size: { widthMm: 50, heightMm: 50, qrSizeMm: 25 },
  layout: { ...DEFAULT_LABEL_LAYOUT, qrPosition: 'top' as const, bleedMm: 1, border: 'thin' as const },
  labels: [
    { tagUrl: URL, lines: ['QZ-000001', 'Item 1 of 2', 'Laptop Dell XPS 13'] },
    { tagUrl: URL, lines: ['QZ-000001', 'Item 2 of 2', 'Charger'] },
  ],
  copies: 2,
  logo: null,
};

describe('buildLabelPdf', () => {
  it('makes one page per copy of each label, at the exact size plus bleed', async () => {
    const doc = await PDFDocument.load(await buildLabelPdf(sheet));
    const pages = doc.getPages();
    expect(pages).toHaveLength(4);
    for (const page of pages) {
      expect(page.getWidth()).toBeCloseTo(52 * MM_TO_PT, 3);
      expect(page.getHeight()).toBeCloseTo(52 * MM_TO_PT, 3);
      const trim = page.getTrimBox();
      expect(trim.x).toBeCloseTo(1 * MM_TO_PT, 3);
      expect(trim.width).toBeCloseTo(50 * MM_TO_PT, 3);
    }
    expect(doc.getTitle()).toBe('QZ-000001');
  });

  it('still builds when text has letters the PDF font cannot draw', async () => {
    const bytes = await buildLabelPdf({
      ...sheet,
      copies: 1,
      labels: [{ tagUrl: URL, lines: ['QZ-000002', 'محمد علي', 'राहुल', 'Zoë – “quoted”'] }],
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(1);
  });

  it('ignores a damaged logo', async () => {
    const bytes = await buildLabelPdf({
      ...sheet,
      copies: 1,
      logo: { bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]), type: 'png' },
      layout: { ...sheet.layout, showLogo: true },
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
  });
});
