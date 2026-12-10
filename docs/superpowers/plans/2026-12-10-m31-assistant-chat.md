# M31 Assistant core and chat link: plan

**Goal:** a customer opens `/t/{token}/chat`, picks a language the company offers and chats with an AI that answers
only from their ticket's public view. **Spec:** `docs/superpowers/specs/2026-12-10-customer-assistant-design.md` §3, §5.

## Tasks
1. Env `GEMINI_API_KEY` (optional), `GEMINI_CHAT_MODEL` (`gemini-3.5-flash-lite`), `GEMINI_LIVE_MODEL`
   (`gemini-4-live`); `.env.example`; tests set a fake key and stub `fetch`.
2. `services/assistant`: `buildFacts`/`systemPrompt` (pure, unit tested), `TOOL_DECLARATIONS` + `runTool`
   (`get_ticket_status`, `request_callback`; bound to the token), `generateContent` over REST, `openAssistant`,
   `isAssistantOpen`, `chat` (30 turns per ticket per 10 minutes, up to 3 tool rounds, thought signatures kept).
3. `ChatSchema` in `shared/schemas/assistant.ts`; `PreferredLanguage` type; strings `STRINGS.assistant` and errors
   `QZ_ASSISTANT_OFF`, `QZ_ASSISTANT_UNAVAILABLE`, `QZ_LANGUAGE`.
4. Pages: `/t/[token]/chat` (`AssistantFrame`, `LanguagePicker`, `ChatPanel`, `chatAction`); tracking page shows
   "Talk to our assistant" and "Chat with our assistant" only when the assistant is open.
5. Tests: `context.test.ts` (4), `tests/integration/assistant.int.test.ts` (7: public data only, signed tool call
   returned, callback booked, unknown tool, voice off, dead link, language refused, Google refusing, rate limit).

## Decisions (PLAN §16)
- Q134: chat is offered under the same switch as the voice agent (plan, switch, balance) and is not charged per
  message; no transcript is stored.
