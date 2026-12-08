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
