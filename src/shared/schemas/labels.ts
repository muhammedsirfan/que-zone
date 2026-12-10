import { z } from 'zod';
import { isReadableOnWhite } from '@/shared/domain/colour';
import { LABEL_FIELDS } from '@/shared/domain/enums';
import { emptyAsUndefined } from './common';

const millimetres = z.coerce.number().positive().max(500);

export const QR_POSITIONS = ['left', 'top', 'right'] as const;
export const LABEL_BORDERS = ['none', 'thin', 'thick'] as const;
export const LABEL_ALIGNS = ['left', 'center'] as const;

/** Forms send checkboxes as 'on' or nothing. */
const checkbox = z.preprocess((value) => value === true || value === 'on' || value === 'true', z.boolean());

/**
 * How a label is laid out (spec §6.4). Stored in `label_presets.layout`; anything missing takes the
 * default, so rows saved before M16 (`{}`) still read.
 */
export const LabelLayoutSchema = z.object({
  qrPosition: z.enum(QR_POSITIONS).default('left'),
  showLogo: checkbox.default(false),
  border: z.enum(LABEL_BORDERS).default('none'),
  /** Blank space inside the cut line. */
  marginMm: z.coerce.number().min(0).max(10).default(1.5),
  /** Extra printed area outside the cut line, for printers that need it. */
  bleedMm: z.coerce.number().min(0).max(5).default(0),
  fontScale: z.coerce.number().min(0.5).max(2).default(1),
  align: z.enum(LABEL_ALIGNS).default('left'),
  /** The QR's colour (M19). Dark only, so every scanner still reads it (spec §17 item 7). */
  qrColor: z.string().trim().toLowerCase().refine(isReadableOnWhite, 'qr_too_light').default('#000000'),
  /** The company logo in the middle of the QR (Q95). Raises error correction to H. */
  qrLogo: checkbox.default(false),
});
export type LabelLayout = z.infer<typeof LabelLayoutSchema>;

export const DEFAULT_LABEL_LAYOUT: LabelLayout = LabelLayoutSchema.parse({});

/** Reads a stored layout; a broken one falls back to the defaults rather than stopping printing. */
export function readLayout(stored: unknown): LabelLayout {
  const parsed = LabelLayoutSchema.safeParse(stored ?? {});
  return parsed.success ? parsed.data : DEFAULT_LABEL_LAYOUT;
}

export const LabelPresetSchema = z
  .object({
    id: emptyAsUndefined(z.uuid()),
    name: z.string().trim().min(1).max(60),
    widthMm: millimetres,
    heightMm: millimetres,
    qrSizeMm: millimetres,
    fields: z.array(z.enum(LABEL_FIELDS)),
    layout: LabelLayoutSchema.prefault({}),
  })
  .refine((p) => p.qrSizeMm <= Math.min(p.widthMm, p.heightMm), {
    path: ['qrSizeMm'],
    message: 'qr_too_big',
  });

export const ServiceTypePresetSchema = z.object({ serviceTypeId: z.uuid(), labelPresetId: z.uuid() });

/** Below this a phone camera may not read the code (PLAN R6). A warning, not a rule. */
export const MIN_READABLE_QR_MM = 15;
export const MAX_LABEL_COPIES = 20;

/** Sizes offered when printing, besides the company's own label designs (Q97). Width × height in mm. */
export const COMMON_LABEL_SIZES = [
  [40, 30],
  [50, 25],
  [50, 50],
  [62, 29],
  [100, 50],
  [100, 75],
] as const;

/** What the print dialog asks for (spec §17 item 6). Anything missing takes the ticket's own label. */
export const LabelPrintOptionsSchema = z.object({
  presetId: emptyAsUndefined(z.uuid()),
  /** `50x25`, or `custom` with `widthMm`/`heightMm`. Empty: the design's own size. */
  size: emptyAsUndefined(z.string().regex(/^(\d{1,3}(\.\d)?x\d{1,3}(\.\d)?|custom)$/)),
  widthMm: emptyAsUndefined(z.coerce.number().min(10).max(200)),
  heightMm: emptyAsUndefined(z.coerce.number().min(10).max(200)),
  /** 1-based item numbers; empty means every item. */
  items: emptyAsUndefined(z.string().regex(/^\d{1,3}(,\d{1,3})*$/)),
  copies: z.coerce.number().int().min(1).max(MAX_LABEL_COPIES).catch(1).default(1),
});
export type LabelPrintOptions = z.infer<typeof LabelPrintOptionsSchema>;

/** The printed size for the options, or null for the design's own size. */
export function chosenSize(options: LabelPrintOptions): { widthMm: number; heightMm: number } | null {
  if (!options.size) return null;
  if (options.size === 'custom') {
    return options.widthMm && options.heightMm
      ? { widthMm: options.widthMm, heightMm: options.heightMm }
      : null;
  }
  const [width, height] = options.size.split('x').map(Number);
  return width! >= 10 && height! >= 10 && width! <= 200 && height! <= 200
    ? { widthMm: width!, heightMm: height! }
    : null;
}

/** A label at least this much wider than tall puts its QR at the side; a squarer one puts it on top. */
const WIDE = 1.25;

/**
 * The design at another size. Same shape: the QR keeps its share of the label. A different shape: the QR
 * moves to suit it (side on a wide label, top on a square one), as a new company's first design does.
 */
export function resized<
  T extends { widthMm: number; heightMm: number; qrSizeMm: number; layout: LabelLayout },
>(preset: T, size: { widthMm: number; heightMm: number }): T {
  const wasWide = preset.widthMm / preset.heightMm >= WIDE;
  const wide = size.widthMm / size.heightMm >= WIDE;
  const round = (mm: number) => Math.round(mm * 10) / 10;
  if (wasWide === wide || (wide && preset.layout.qrPosition !== 'top')) {
    const share = preset.qrSizeMm / Math.min(preset.widthMm, preset.heightMm);
    return { ...preset, ...size, qrSizeMm: round(Math.min(size.widthMm, size.heightMm) * share) };
  }
  return wide
    ? {
        ...preset,
        ...size,
        qrSizeMm: round(Math.min(size.heightMm - 3, size.widthMm * 0.6)),
        layout: { ...preset.layout, qrPosition: 'left', align: 'left' },
      }
    : {
        ...preset,
        ...size,
        qrSizeMm: round(Math.min(size.widthMm, size.heightMm) * 0.5),
        layout: { ...preset.layout, qrPosition: 'top', align: 'center' },
      };
}
