import { z } from 'zod';
import { CALL_CHANNELS, CALL_OUTCOMES, PREFERRED_LANGUAGES } from '@/shared/domain/enums';

/** A finished call as a provider reports it. Every provider is turned into this one shape. */
export const CallEventSchema = z.object({
  type: z.literal('call.ended'),
  externalId: z.string().min(1).max(200),
  channel: z.enum(CALL_CHANNELS),
  language: z.enum(PREFERRED_LANGUAGES),
  durationSeconds: z
    .number()
    .int()
    .min(0)
    .max(4 * 3600),
  outcome: z.enum(CALL_OUTCOMES),
  summary: z.string().max(2000).optional(),
  ticketNumber: z.string().max(40).optional(),
  verified: z.boolean(),
  /** Only the last four digits are kept (Q114). */
  callerPhone: z.string().max(40).optional(),
});
export type CallEvent = z.infer<typeof CallEventSchema>;

/**
 * A voice AI provider (spec §6.8). A real one (Vapi, ElevenLabs, Retell) checks its own webhook signature in
 * `parseWebhook`; none is connected yet (Q115).
 */
export interface VoiceProvider {
  key: string;
  /** The address of a call in the browser, or null when the provider has none. */
  createWebSession(input: { businessId: string; language: string }): Promise<{ url: string | null }>;
  parseWebhook(request: Request): Promise<CallEvent>;
}

/** The built-in provider behind "Simulate a call": no network, no secret. */
export const SimulatorVoiceProvider: VoiceProvider = {
  key: 'simulator',
  async createWebSession() {
    // No calls in the browser: the page shows its placeholder (Q116).
    return { url: null };
  },
  async parseWebhook(request) {
    return CallEventSchema.parse(await request.json());
  },
};
