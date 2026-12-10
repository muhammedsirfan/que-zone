# assistant

The customer assistant on the tracking link `/t/{token}`: a text chat (M31) and, through `services/voice`, the live
web call (M32). Design: `docs/superpowers/specs/2026-12-10-customer-assistant-design.md`; provider choice Q133.

- `openAssistant(token)`: the ticket's public view plus the company's languages and greetings. Refused without
  `GEMINI_API_KEY`, when the company's voice agent is not open (plan, switch, balance), or for a dead link.
- `chat(token, input)`: one turn on `GEMINI_CHAT_MODEL`; the browser sends the last 12 messages, nothing is
  stored; 30 turns per ticket per 10 minutes.
- `buildFacts(view)` and `systemPrompt(...)`: what the model is told. Facts come only from `tracking.getView`, the
  customer's own whitelisted view, so internal notes and other tickets cannot reach the model.
- `TOOL_DECLARATIONS` and `runTool(token, name, args)`: `get_ticket_status` and `request_callback`. Neither takes a
  ticket number; both are bound to the token on the server.
- `gemini.ts`: `generateContent` over REST with `fetch` (no SDK). Failures become `QZ_ASSISTANT_UNAVAILABLE`; the
  details go to the log only.
