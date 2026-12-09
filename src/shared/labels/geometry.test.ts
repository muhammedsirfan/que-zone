import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LABEL_LAYOUT,
  LabelLayoutSchema,
  LabelPresetSchema,
  readLayout,
} from '@/shared/schemas/labels';
import { labelGeometry, LINE_HEIGHT, MM_TO_PT } from './geometry';

const layout = (changes: Partial<typeof DEFAULT_LABEL_LAYOUT> = {}) => ({
  ...DEFAULT_LABEL_LAYOUT,
  ...changes,
});
const inside = (outer: { width: number; height: number }, x: number, y: number, w: number, h: number) =>
  x >= 0 && y >= 0 && x + w <= outer.width + 1e-9 && y + h <= outer.height + 1e-9;

describe('label layout', () => {
  it('reads old rows and form values', () => {
    expect(readLayout({})).toEqual(DEFAULT_LABEL_LAYOUT);
    expect(readLayout({ qrPosition: 'sideways' })).toEqual(DEFAULT_LABEL_LAYOUT);
    expect(LabelLayoutSchema.parse({ showLogo: 'on', marginMm: '2' })).toMatchObject({
      showLogo: true,
      marginMm: 2,
    });
    const preset = LabelPresetSchema.parse({
      name: 'A',
      widthMm: 50,
      heightMm: 50,
      qrSizeMm: 20,
      fields: [],
    });
    expect(preset.layout).toEqual(DEFAULT_LABEL_LAYOUT);
  });
});

describe('labelGeometry', () => {
  const size = { widthMm: 50, heightMm: 25, qrSizeMm: 20 };

  it('puts the QR on the left with the text beside it, all inside the label', () => {
    const g = labelGeometry(size, layout(), { lines: 3, logo: false });
    expect(g.page).toEqual({ width: 50, height: 25 });
    expect(g.qr.size).toBe(20);
    expect(g.qr.x).toBe(1.5);
    expect(g.lines).toHaveLength(3);
    for (const line of g.lines) {
      expect(line.x).toBeGreaterThan(g.qr.x + g.qr.size);
      expect(inside(g.page, line.x, line.y, line.width, line.fontMm * LINE_HEIGHT)).toBe(true);
    }
    expect(g.lines[0]!.bold).toBe(true);
  });

  it('puts the QR on the right or on top', () => {
    const right = labelGeometry(size, layout({ qrPosition: 'right' }), { lines: 1, logo: false });
    expect(right.qr.x + right.qr.size).toBeCloseTo(50 - 1.5);
    expect(right.lines[0]!.x + right.lines[0]!.width).toBeLessThan(right.qr.x);

    const top = labelGeometry({ widthMm: 50, heightMm: 50, qrSizeMm: 25 }, layout({ qrPosition: 'top' }), {
      lines: 2,
      logo: true,
    });
    expect(top.qr.x).toBeCloseTo(12.5);
    expect(top.logo!.y).toBeGreaterThan(top.qr.y + top.qr.size);
    expect(top.lines[0]!.y).toBeGreaterThan(top.logo!.y + top.logo!.height);
  });

  it('leaves off text that does not fit, never drawing outside the label', () => {
    const tiny = labelGeometry({ widthMm: 40, heightMm: 30, qrSizeMm: 26 }, layout(), {
      lines: 9,
      logo: true,
    });
    expect(tiny.lines.length).toBeLessThan(9);
    for (const line of tiny.lines)
      expect(inside(tiny.page, line.x, line.y, line.width, line.fontMm * LINE_HEIGHT)).toBe(true);
    const full = labelGeometry({ widthMm: 30, heightMm: 30, qrSizeMm: 30 }, layout(), {
      lines: 3,
      logo: false,
    });
    expect(full.lines).toEqual([]);
    expect(full.qr.size).toBe(27);
  });

  it('adds bleed around the cut line and draws the border inside it', () => {
    const g = labelGeometry(size, layout({ bleedMm: 2, border: 'thick' }), { lines: 1, logo: false });
    expect(g.page).toEqual({ width: 54, height: 29 });
    expect(g.trim).toEqual({ x: 2, y: 2, width: 50, height: 25 });
    expect(g.border!.x).toBeGreaterThan(2);
    expect(g.border!.x + g.border!.width).toBeLessThan(52);
    expect(g.border!.strokeMm).toBe(0.6);
    expect(g.qr.x).toBe(3.5);
  });

  it('converts millimetres to points', () => {
    expect(50 * MM_TO_PT).toBeCloseTo(141.73, 2);
  });
});
