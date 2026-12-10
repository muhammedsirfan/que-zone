import { getEnv } from '@/server/env';
import { AppError } from '@/server/lib/errors';
import { logger } from '@/server/lib/logger';
import { STRINGS } from '@/shared/strings/en';

/** Google's Gemini API (Q133). Called with `fetch`; no SDK. The key never leaves the server. */
export const GEMINI_BASE = 'https://generativelanguage.googleapis.com';

export interface GeminiPart {
  text?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: { id?: string; name: string; response: Record<string, unknown> };
  /** Gemini 3 models sign their tool calls; the part is sent back unchanged so the signature survives. */
  thoughtSignature?: string;
  thought?: boolean;
}

export interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}

export interface FunctionDeclaration {
  name: string;
  description: string;
  parameters?: { type: 'OBJECT'; properties: Record<string, { type: 'STRING'; description: string }> };
}

export class AssistantUnavailableError extends AppError {
  constructor() {
    super('QZ_ASSISTANT_UNAVAILABLE', STRINGS.errors.QZ_ASSISTANT_UNAVAILABLE);
  }
}

export function assistantKey(): string | undefined {
  return getEnv().GEMINI_API_KEY;
}

/** One model turn. Throws `AssistantUnavailableError` on any failure; the details go to the log only. */
export async function generateContent(input: {
  model: string;
  systemInstruction: string;
  contents: GeminiContent[];
  tools: FunctionDeclaration[];
}): Promise<GeminiContent> {
  const key = assistantKey();
  if (!key) throw new AssistantUnavailableError();
  let response: Response;
  try {
    response = await fetch(
      `${GEMINI_BASE}/v1beta/models/${encodeURIComponent(input.model)}:generateContent`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: input.systemInstruction }] },
          contents: input.contents,
          tools: [{ functionDeclarations: input.tools }],
          generationConfig: { temperature: 0.3, maxOutputTokens: 600 },
        }),
        signal: AbortSignal.timeout(20_000),
      },
    );
  } catch (error) {
    logger.warn('assistant: gemini unreachable', { error });
    throw new AssistantUnavailableError();
  }
  if (!response.ok) {
    // Google's error text names the problem (bad key, quota) and never holds customer data we sent.
    logger.warn('assistant: gemini refused', {
      status: response.status,
      body: (await response.text()).slice(0, 500),
    });
    throw new AssistantUnavailableError();
  }
  const body = (await response.json()) as {
    candidates?: { content?: GeminiContent }[];
    usageMetadata?: Record<string, unknown>;
  };
  const content = body.candidates?.[0]?.content;
  if (!content?.parts?.length) {
    logger.warn('assistant: gemini sent no answer', { usage: body.usageMetadata });
    throw new AssistantUnavailableError();
  }
  return { role: 'model', parts: content.parts };
}
