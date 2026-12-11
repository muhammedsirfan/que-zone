import { getEnv } from '@/server/env';
import { isChatOpen, recordChat } from '@/server/services/billing';
import { ForbiddenError, NotFoundError, ValidationError } from '@/server/lib/errors';
import { resolveToken } from '@/server/services/qr';
import { hit } from '@/server/services/ratelimit';
import { getVoiceConfig } from '@/server/services/tenancy';
import { getView, type TrackingView } from '@/server/services/tracking';
import {
  assertOpenWebCall,
  closeWebCall,
  isWebCallOpen,
  openWebCall,
  WEB_CALL_MAX_SECONDS,
  type VoiceProvider,
  type WebSession,
} from '@/server/services/voice';
import type { PreferredLanguage } from '@/shared/domain/enums';
import { ChatSchema, StartWebCallSchema, WebCallUsageSchema } from '@/shared/schemas/assistant';
import { STRINGS } from '@/shared/strings/en';
import { buildFacts, systemPrompt, type TicketFacts } from './context';
import {
  assistantKey,
  AssistantUnavailableError,
  generateContent,
  type GeminiContent,
  type GeminiPart,
} from './gemini';
import { GeminiLiveProvider } from './live';
import { runTool, TOOL_DECLARATIONS } from './tools';

/** Tool rounds per answer: a status read and a callback is two. */
const MAX_TOOL_ROUNDS = 3;

export interface AssistantAccess {
  token: string;
  businessId: string;
  ticketId: string;
  view: TrackingView;
  facts: TicketFacts;
  languages: PreferredLanguage[];
  greeting: Record<PreferredLanguage, string>;
}

/** The chat and the web call both need Standard or up (features `chat` and `voice`, M34, Q149). */
export type AssistantKind = 'chat' | 'voice';

/**
 * The assistant for one tracking token, or the reason there is none. Open only with a Gemini key, the
 * plan and credits allowing that kind, and the customer link working. The company's phone switch does not
 * apply to the web call (Q150).
 */
export async function openAssistant(token: string, kind: AssistantKind): Promise<AssistantAccess> {
  const found = await resolveToken(token);
  if (!found) throw new NotFoundError();
  if (!assistantKey()) throw new ForbiddenError('QZ_ASSISTANT_OFF', STRINGS.errors.QZ_ASSISTANT_OFF);
  const open = kind === 'voice' ? await isWebCallOpen(found.businessId) : await isChatOpen(found.businessId);
  if (!open) throw new ForbiddenError('QZ_ASSISTANT_OFF', STRINGS.errors.QZ_ASSISTANT_OFF);
  const view = await getView(token);
  const facts = view && buildFacts(view);
  if (!view || !facts) throw new NotFoundError();
  const config = await getVoiceConfig(found.businessId);
  return {
    token,
    businessId: found.businessId,
    ticketId: found.ticketId,
    view,
    facts,
    languages: config.languages,
    greeting: config.greeting,
  };
}

/** For pages: whether to offer the chat or the call, without throwing. */
export async function isAssistantOpen(token: string, kind: AssistantKind): Promise<boolean> {
  try {
    await openAssistant(token, kind);
    return true;
  } catch {
    return false;
  }
}

export function assertLanguage(access: AssistantAccess, language: PreferredLanguage): void {
  if (!access.languages.includes(language)) {
    throw new ValidationError(undefined, 'QZ_LANGUAGE', STRINGS.errors.QZ_LANGUAGE);
  }
}

/** The words the prompt uses for the item and the ticket, from the business's own vocabulary. */
export function promptWords(view: TrackingView) {
  return { item: view.vocabulary.item.one, ticket: view.vocabulary.ticket.one };
}

const textOf = (parts: GeminiPart[]) =>
  parts
    .filter((p) => p.text && !p.thought)
    .map((p) => p.text)
    .join('')
    .trim();

/**
 * One chat turn (spec §5). The browser keeps the conversation and sends its last messages; nothing is stored.
 * Rate limited per ticket.
 */
export async function chat(token: string, raw: unknown): Promise<{ reply: string }> {
  const input = ChatSchema.parse(raw);
  const access = await openAssistant(token, 'chat');
  assertLanguage(access, input.language);
  await hit(`assistant-chat:${access.ticketId}`, { max: 30, windowSec: 600 });
  // A conversation is counted (and charged beyond the plan's chats) when its first message arrives (M34).
  if (input.messages.filter((m) => m.role === 'user').length === 1) {
    await recordChat(access.businessId, { ticketId: access.ticketId, language: input.language });
  }

  const system = systemPrompt({
    language: input.language,
    facts: access.facts,
    words: promptWords(access.view),
    mode: 'chat',
  });
  const contents: GeminiContent[] = input.messages.map((m) => ({
    role: m.role === 'user' ? 'user' : 'model',
    parts: [{ text: m.text }],
  }));

  for (let round = 0; round <= MAX_TOOL_ROUNDS; round += 1) {
    const reply = await generateContent({
      model: getEnv().GEMINI_CHAT_MODEL,
      systemInstruction: system,
      contents,
      tools: TOOL_DECLARATIONS,
    });
    const calls = reply.parts.filter((p) => p.functionCall);
    if (calls.length === 0 || round === MAX_TOOL_ROUNDS) {
      const text = textOf(reply.parts);
      return { reply: text || STRINGS.assistant.noAnswer };
    }
    contents.push(reply);
    const responses: GeminiPart[] = [];
    for (const part of calls) {
      const call = part.functionCall!;
      responses.push({
        functionResponse: {
          id: call.id,
          name: call.name,
          response: await runTool(token, call.name, call.args),
        },
      });
    }
    contents.push({ role: 'user', parts: responses });
  }
  return { reply: STRINGS.assistant.noAnswer };
}

// ---------------------------------------------------------------- live web call (M32)

/**
 * Starts a web call: checks the assistant is open in that language, opens the call row (server clock) and has
 * the provider mint a one-use token with the prompt and tools fixed in it. Five calls per ticket per 30 min.
 */
export async function startWebCall(
  token: string,
  raw: unknown,
  provider: VoiceProvider = GeminiLiveProvider,
): Promise<WebSession & { callId: string }> {
  const input = StartWebCallSchema.parse(raw);
  const access = await openAssistant(token, 'voice');
  assertLanguage(access, input.language);
  await hit(`assistant-call:${access.ticketId}`, { max: 5, windowSec: 1800 });

  const target = { businessId: access.businessId, ticketId: access.ticketId };
  const call = await openWebCall(target, { provider: provider.key, language: input.language });
  const greeting = access.greeting[input.language]?.trim() || undefined;
  try {
    const session = await provider.createWebSession({
      language: input.language,
      systemInstruction: systemPrompt({
        language: input.language,
        facts: access.facts,
        words: promptWords(access.view),
        mode: 'voice',
        greeting,
      }),
      tools: TOOL_DECLARATIONS,
      maxSeconds: WEB_CALL_MAX_SECONDS,
    });
    if (!session) throw new AssistantUnavailableError();
    return { ...session, callId: call.id };
  } catch (error) {
    // No session, no call: end it at once (0 seconds costs nothing) and tell the customer.
    await closeWebCall(target, call.id, null).catch(() => undefined);
    throw error;
  }
}

/** The agent asked for a tool during a call. Only while that call of this ticket is open. */
export async function webCallTool(
  token: string,
  callId: string,
  name: string,
  args: unknown,
): Promise<Record<string, unknown>> {
  const found = await resolveToken(token);
  if (!found) throw new NotFoundError();
  await assertOpenWebCall(found, callId);
  await hit(`assistant-tool:${callId}`, { max: 40, windowSec: 600 });
  return runTool(token, name, args);
}

/** The customer hung up (or the page closed). Charged on the server's clock. */
export async function endWebCall(
  token: string,
  callId: string,
  rawUsage: unknown,
): Promise<{ durationSeconds: number; costMinor: number }> {
  const found = await resolveToken(token);
  if (!found) throw new NotFoundError();
  return closeWebCall(found, callId, WebCallUsageSchema.parse(rawUsage));
}
