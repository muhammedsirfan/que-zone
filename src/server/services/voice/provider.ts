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

/** What the browser needs to open a call: where to connect and with which short-lived credential (M32). */
export interface WebSession {
  provider: string;
  /** The address the browser connects to, with its one-use token. */
  url: string;
  model: string;
  /** The call ends by itself after this long. */
  maxSeconds: number;
}

/** What a provider needs to set up a web call: the instructions and tools are fixed on the server. */
export interface WebSessionInput {
  language: 'en' | 'ar' | 'hi';
  systemInstruction: string;
  tools: unknown[];
  maxSeconds: number;
}

/**
 * A voice AI provider (spec §6.8). The web call (M32) uses `createWebSession`; Gemini Live is the first real
 * one (`services/assistant`, Q133). A phone provider (Vapi, Retell, LiveKit) would check its own webhook
 * signature in `parseWebhook` (Q115).
 */
export interface VoiceProvider {
  key: string;
  /** A browser session, or null when the provider has no calls in the browser. */
  createWebSession(input: WebSessionInput): Promise<WebSession | null>;
  parseWebhook(request: Request): Promise<CallEvent>;
}

/** The built-in provider behind "Simulate a call": no network, no secret. */
export const SimulatorVoiceProvider: VoiceProvider = {
  key: 'simulator',
  async createWebSession() {
    // No calls in the browser: the page shows its placeholder (Q116).
    return null;
  },
  async parseWebhook(request) {
    return CallEventSchema.parse(await request.json());
  },
};
