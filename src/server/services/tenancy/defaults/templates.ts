import type { CUSTOM_FIELD_TYPES, TemplateKey } from '@/shared/domain/enums';
import type { Vocabulary } from '@/shared/domain/vocabulary';

/** A custom field a template starts a service type with. The key is fixed so tests and docs can name it. */
interface FieldTemplate {
  key: string;
  label: string;
  type: (typeof CUSTOM_FIELD_TYPES)[number];
  options?: string[];
  isRequired?: boolean;
  isPublic?: boolean;
}

interface ServiceTypeTemplate {
  key: string;
  name: string;
  itemIdentifierLabel: string;
  /** Which of the two default label sizes the type prints. */
  presetRef: 'small' | 'large';
  fields: FieldTemplate[];
}

export interface BusinessTemplate {
  name: string;
  /** Only the words that differ from the product defaults. */
  vocabulary: Partial<Vocabulary>;
  serviceTypes: ServiceTypeTemplate[];
}

/** Starting points for a new business (M11). Copied at provisioning; the business may change everything. */
export const TEMPLATES: Record<TemplateKey, BusinessTemplate> = {
  electronics: {
    name: 'Electronics & devices',
    vocabulary: { item: { one: 'device', many: 'devices' } },
    serviceTypes: [
      {
        key: 'electronics',
        name: 'Laptop & electronics repair',
        itemIdentifierLabel: 'Serial number',
        presetRef: 'small',
        fields: [
          { key: 'accessories', label: 'Accessories received', type: 'text' },
          { key: 'data_backup', label: 'Data backup needed', type: 'boolean' },
        ],
      },
    ],
  },
  vehicles: {
    name: 'Vehicles',
    vocabulary: {
      item: { one: 'vehicle', many: 'vehicles' },
      technician: { one: 'mechanic', many: 'mechanics' },
      repair: { one: 'service', many: 'services' },
    },
    serviceTypes: [
      {
        key: 'car',
        name: 'Car service',
        itemIdentifierLabel: 'Plate number',
        presetRef: 'large',
        fields: [
          { key: 'odometer_km', label: 'Odometer (km)', type: 'number' },
          {
            key: 'fuel_level',
            label: 'Fuel level',
            type: 'select',
            options: ['Empty', 'Quarter', 'Half', 'Three quarters', 'Full'],
          },
          { key: 'keys_handed_over', label: 'Keys handed over', type: 'boolean' },
        ],
      },
    ],
  },
  appliances: {
    name: 'Home appliances',
    vocabulary: {
      item: { one: 'appliance', many: 'appliances' },
      technician: { one: 'engineer', many: 'engineers' },
    },
    serviceTypes: [
      {
        key: 'appliance',
        name: 'Appliance repair',
        itemIdentifierLabel: 'Serial number',
        presetRef: 'small',
        fields: [
          { key: 'purchase_date', label: 'Purchase date', type: 'date' },
          { key: 'under_warranty', label: 'Under warranty', type: 'boolean' },
          {
            key: 'service_location',
            label: 'Pickup or on-site',
            type: 'select',
            options: ['Brought in', 'Home visit', 'Pickup'],
          },
        ],
      },
    ],
  },
  other: {
    name: 'Other repairs',
    vocabulary: {},
    serviceTypes: [
      {
        key: 'general',
        name: 'General repair',
        itemIdentifierLabel: 'Reference number',
        presetRef: 'small',
        fields: [],
      },
    ],
  },
};
