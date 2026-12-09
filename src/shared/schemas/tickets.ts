import { z } from 'zod';
import { PREFERRED_LANGUAGES, TICKET_PRIORITIES } from '@/shared/domain/enums';
import { STRINGS } from '@/shared/strings/en';
import { emptyAsUndefined, optionalText } from './common';

const required = (max: number) => z.string().trim().min(1, STRINGS.validation.required).max(max);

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
    itemType: required(80),
    itemBrand: optionalText(80),
    itemModel: optionalText(80),
    itemIdentifier: optionalText(80),
    itemConditionNotes: optionalText(2000),
    problemDescription: required(4000),
    priority: z.enum(TICKET_PRIORITIES).default('normal'),
    expectedDate: emptyAsUndefined(z.iso.date(STRINGS.validation.date)),
    assignedTechnicianId: emptyAsUndefined(z.uuid()),
    /** Checked against the service type's field definitions by `tickets.createTicket`. */
    customFields: z.record(z.string(), z.unknown()).optional(),
  })
  .superRefine((value, context) => {
    if (value.customerId) return;
    for (const field of ['phone', 'fullName'] as const) {
      if (!value[field])
        context.addIssue({ code: 'custom', path: [field], message: STRINGS.validation.required });
    }
  });

export type IntakeInput = z.input<typeof IntakeSchema>;
export type IntakeData = z.output<typeof IntakeSchema>;
