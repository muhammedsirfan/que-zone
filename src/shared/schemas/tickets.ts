import { z } from 'zod';
import { PREFERRED_LANGUAGES, TICKET_PRIORITIES } from '@/shared/domain/enums';
import { STRINGS } from '@/shared/strings/en';
import { emptyAsUndefined, optionalText } from './common';

const required = (max: number) => z.string().trim().min(1, STRINGS.validation.required).max(max);

/** PLAN Q73. */
export const MAX_ITEMS = 10;
export const MAX_ACCESSORIES = 20;

/** Accessories as chips. Blank and repeated entries are dropped. */
const Accessories = z
  .array(z.string().trim().max(60, STRINGS.validation.tooLong))
  .max(MAX_ACCESSORIES)
  .default([])
  .transform((list) => [...new Set(list.filter(Boolean))]);

/** One thing the customer brought in (M15). The first item's problem is required (PLAN Q72). */
export const ItemSchema = z.object({
  itemType: required(80),
  brand: optionalText(80),
  model: optionalText(80),
  identifier: optionalText(80),
  accessories: Accessories,
  conditionNotes: optionalText(2000),
  problem: optionalText(4000),
});

export type ItemInput = z.input<typeof ItemSchema>;
export type ItemData = z.output<typeof ItemSchema>;

/** The intake form. Either an existing customer id, or the details of a new customer. */
export const IntakeSchema = z
  .object({
    customerId: emptyAsUndefined(z.uuid()),
    phone: optionalText(30),
    fullName: optionalText(120),
    email: emptyAsUndefined(z.email(STRINGS.validation.email).max(254)),
    preferredLanguage: z.enum(PREFERRED_LANGUAGES).default('en'),
    recordingConsent: z.boolean().default(false),
    serviceTypeId: z.uuid(STRINGS.validation.required),
    items: z.array(ItemSchema).min(1).max(MAX_ITEMS),
    /** An internal note written at the desk, saved as the first note of the ticket. */
    intakeNote: optionalText(4000),
    priority: z.enum(TICKET_PRIORITIES).default('normal'),
    expectedDate: emptyAsUndefined(z.iso.date(STRINGS.validation.date)),
    assignedTechnicianId: emptyAsUndefined(z.uuid()),
    /** Checked against the service type's field definitions by `tickets.createTicket`. */
    customFields: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((value, context) => {
    if (value.items[0] && !value.items[0].problem) {
      context.addIssue({
        code: 'custom',
        path: ['items', 0, 'problem'],
        message: STRINGS.validation.required,
      });
    }
    if (value.customerId) return;
    // Email is required: status emails and the tracking link reach the customer through it (Q157).
    for (const field of ['phone', 'fullName', 'email'] as const) {
      if (!value[field])
        context.addIssue({ code: 'custom', path: [field], message: STRINGS.validation.required });
    }
  });

export type IntakeInput = z.input<typeof IntakeSchema>;
export type IntakeData = z.output<typeof IntakeSchema>;

const TicketVersion = { ticketId: z.uuid(), expectedVersion: z.number().int().positive() };

export const AddItemSchema = z.object({ ...TicketVersion, item: ItemSchema });
export const UpdateItemSchema = z.object({ ...TicketVersion, itemId: z.uuid(), item: ItemSchema });
export const RemoveItemSchema = z.object({ ...TicketVersion, itemId: z.uuid() });
export const UpdateCustomFieldsSchema = z.object({
  ...TicketVersion,
  /** Checked against the service type's field definitions by `tickets.updateCustomFields`. */
  customFields: z.record(z.string(), z.unknown()),
});
