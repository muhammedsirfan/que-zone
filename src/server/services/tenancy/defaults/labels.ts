import type { LabelField } from '@/shared/domain/enums';

export const DEFAULT_LABEL_PRESETS = [
  {
    ref: 'small',
    name: 'Small (laptops, devices)',
    widthMm: 50,
    heightMm: 25,
    qrSizeMm: 20,
    fields: ['ticket_number', 'item_summary', 'received_date'] satisfies LabelField[],
    isDefault: true,
  },
  {
    ref: 'large',
    name: 'Large (vehicles)',
    widthMm: 100,
    heightMm: 60,
    qrSizeMm: 40,
    fields: [
      'ticket_number',
      'item_identifier',
      'item_summary',
      'received_date',
      'business_name',
      'business_phone',
    ] satisfies LabelField[],
    isDefault: false,
  },
] as const;

export const DEFAULT_SERVICE_TYPES = [
  {
    key: 'electronics',
    name: 'Laptop & electronics repair',
    itemIdentifierLabel: 'Serial number',
    presetRef: 'small',
  },
  { key: 'car', name: 'Car service', itemIdentifierLabel: 'Plate number', presetRef: 'large' },
] as const;

/**
 * The first label design of a company made from a business type (spec §17 item 7): the type's size, the
 * logo, name and phone on by default. A wide label puts the QR on the left, a squarish one on top.
 */
export function presetForSize(widthMm: number, heightMm: number) {
  const wide = widthMm / heightMm >= 1.25;
  const qrSizeMm = wide
    ? Math.round(Math.min(heightMm - 3, widthMm * 0.6))
    : Math.round(Math.min(widthMm, heightMm) * 0.5);
  return {
    name: `${widthMm} × ${heightMm} mm`,
    widthMm,
    heightMm,
    qrSizeMm,
    fields: [
      'ticket_number',
      'item_index',
      'item_summary',
      'item_identifier',
      'business_name',
      'business_phone',
    ] satisfies LabelField[],
    layout: { qrPosition: wide ? 'left' : 'top', showLogo: true, align: wide ? 'left' : 'center' },
  } as const;
}
