import { getEnv } from '@/server/env';
import { logger } from '@/server/lib/logger';
import type { VoiceProvider } from '@/server/services/voice';
import { AssistantUnavailableError, GEMINI_BASE } from './gemini';

/** BCP-47 hints for the speech recogniser; the prompt sets the language the agent speaks. */
const LANGUAGE_HINT = { en: 'en-US', hi: 'hi-IN', ar: 'ar-XA' } as const;

const LIVE_SOCKET =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained';

/** The body of `POST /v1beta/auth_tokens`. Pure, so the security-relevant parts are unit tested. */
export function liveTokenRequest(input: {
  model: string;
  language: keyof typeof LANGUAGE_HINT;
  systemInstruction: string;
  tools: unknown[];
  maxSeconds: number;
  now: Date;
}) {
  const at = (seconds: number) => new Date(input.now.getTime() + seconds * 1000).toISOString();
  return {
    // One session only, opened within a minute, alive at most a minute past the call's cap.
    uses: 1,
    newSessionExpireTime: at(60),
    expireTime: at(input.maxSeconds + 60),
    // With no field mask, Google takes the whole setup from here and ignores what the browser sends, so the
    // prompt and the tools stay as the server built them.
    bidiGenerateContentSetup: {
      model: `models/${input.model}`,
      generationConfig: { responseModalities: ['AUDIO'] },
      systemInstruction: { parts: [{ text: input.systemInstruction }] },
      tools: [{ functionDeclarations: input.tools }],
      inputAudioTranscription: { languageCodes: [LANGUAGE_HINT[input.language]] },
      outputAudioTranscription: {},
    },
  };
}

/** Gemini Live (Q133): the browser talks to Google directly with a one-use token minted here. */
export const GeminiLiveProvider: VoiceProvider = {
  key: 'gemini-live',
  async createWebSession(input) {
    const env = getEnv();
    if (!env.GEMINI_API_KEY) throw new AssistantUnavailableError();
    const body = liveTokenRequest({ ...input, model: env.GEMINI_LIVE_MODEL, now: new Date() });
    let response: Response;
    try {
      response = await fetch(`${GEMINI_BASE}/v1beta/auth_tokens`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (error) {
      logger.warn('assistant: live token request failed', { error });
      throw new AssistantUnavailableError();
    }
    if (!response.ok) {
      logger.warn('assistant: live token refused', {
        status: response.status,
        body: (await response.text()).slice(0, 500),
      });
      throw new AssistantUnavailableError();
    }
    const { name } = (await response.json()) as { name?: string };
    if (!name) throw new AssistantUnavailableError();
    return {
      provider: 'gemini-live',
      url: `${LIVE_SOCKET}?access_token=${encodeURIComponent(name)}`,
      model: env.GEMINI_LIVE_MODEL,
      maxSeconds: input.maxSeconds,
    };
  },
  async parseWebhook() {
    // Web calls report their end through our own server action; Google sends no webhooks.
    throw new AssistantUnavailableError();
  },
};
