import type { LabelField } from '@/shared/domain/enums';
import type { LabelLayout } from '@/shared/schemas/labels';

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
  layout: LabelLayout;
  isDefault: boolean;
}
