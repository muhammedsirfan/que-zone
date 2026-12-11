import { z } from 'zod';
import { STRINGS } from '@/shared/strings/en';
import { optionalText } from './common';

/** What a customer sends from the tracking page. The token comes from the address, not the form. */
export const TrackingDecisionSchema = z.object({
  estimateId: z.uuid(),
  decision: z.enum(['approved', 'rejected'], { error: STRINGS.validation.required }),
  name: z.string().trim().min(1, STRINGS.validation.required).max(200),
});

/** A message from the customer to the shop (M38, Q155). */
export const CustomerMessageSchema = z.object({
  message: z.string().trim().min(1, STRINGS.validation.required).max(1000, STRINGS.validation.tooLong),
});

export const CallbackRequestSchema = z.object({
  preferredTime: optionalText(200),
  note: optionalText(1000),
});
