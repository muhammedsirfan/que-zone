# Customer assistant: email through Brevo, chat and live web voice call

Status: approved by the user 2026-12-10. Milestones M30 to M32 (§7). This design is binding and fills in spec
`2026-12-09-commercial-platform-design.md` §6.8 (voice provider) and PLAN R12.

## 1. Goal
A customer gets status emails (Brevo). From the email or the tracking page `/t/{token}` they can:
- **talk** to an AI agent in the browser (no phone number), after choosing English, Hindi or Arabic;
- **chat** with the same agent in text.

The agent answers only from the ticket's public status. Everything else (phone calls, WhatsApp) comes later.

## 2. Provider research (December 2026)
These are three kinds of product:
- **Speech-to-speech models**: Google Gemini Live, OpenAI Realtime.
- **Orchestration platforms** (wire speech-to-text, an LLM and text-to-speech together, and sell phone numbers):
  Vapi, Retell, ElevenLabs Agents.
- **Real-time transport and hosting**: LiveKit.

**Chosen: Google Gemini 4 Live (`gemini-4-live`, stable).**

Why:
- It is the only option with a free tier (input and output are free; about 65k tokens a minute, roughly 5 to 15 calls
  at once).
- It officially supports `hi` and `ar`.
- It has function calling, and the lowest paid price ($3 per million audio tokens in, $12 per million out, about
  $0.005 and $0.018 per minute of audio).
- With ephemeral tokens, the browser talks to Google directly, so no agent server is needed.

**Free tier caveat:** Google may use free-tier data to improve its products. Use it for demo data only, and turn on
billing (paid tier) before real customers.

**Cost per conversation minute** (web call, no phone line; 1 USD = 3.6725 AED; our default price is 50 fils a minute):

| Option | USD / min | AED / min | 10k min / month | Margin at 0.50 AED |
|---|---|---|---|---|
| Gemini 4 Live, direct (chosen) | 0.015–0.03 | 0.06–0.11 | ~$220 | ~80–88% |
| OpenAI gpt-realtime-2.1-mini | 0.02–0.05 | 0.07–0.18 | ~$350 | ~65–85% |
| LiveKit Cloud + Gemini Live | 0.025–0.04 | 0.09–0.15 | ~$320 + $50 plan | ~70–80% |
| OpenAI gpt-realtime-2.1 | 0.06–0.18 | 0.22–0.66 | ~$900 | 0–55% |
| ElevenLabs Agents | 0.085–0.10 | 0.31–0.37 | ~$900 | ~25–38% |
| Retell | 0.07–0.125 | 0.26–0.46 | ~$1,000 | ~8–48% |
| Vapi | 0.08–0.14 | 0.29–0.51 | ~$1,100 | ~0–42% |

- **Phone calls later:** add a phone line at about $0.01–0.02 a minute. Use LiveKit Agents with Gemini Live, or
  Vapi or Retell for the fastest numbers.
- **Chat:** a Gemini Flash-Lite model costs well under $0.001 a message.
- **Measuring:** every web call stores the token usage Google reports (`call_sessions.provider_usage`).

Sources: ai.google.dev pricing, model and rate-limit pages; vapi.ai/pricing; retellai.com/pricing;
elevenlabs.io/pricing/agents; livekit.com/pricing; developers.openai.com pricing (all read 2026-12-10).

## 3. Security boundary
- The tracking token identifies exactly one ticket. The assistant's tools take **no ticket number**. The server binds
  them to the token, and they return only what `tracking.getView(token)` returns: public step labels, public notes,
  the current estimate, the expected date and callback state. Internal notes are never read.
- Agent API keys (`/api/v1/agent/*`, which can look up any ticket) are never sent to a browser.
- The system instruction is built on the server and locked into the ephemeral token. The server tool endpoints are the
  real boundary either way, so a customer who rewrites the prompt still cannot reach more data.
- Spend controls:
  - the assistant is open only when `voice.isVoiceOpen(businessId)` is true (plan, switch, wallet);
  - only the business's `settings.voice.languages` are offered;
  - rate limits per tracking token and per address (`services/ratelimit`);
  - a call lasts at most 10 minutes; the ephemeral token has one use and expires after 11 minutes;
  - the charge comes from server time (`started_at` set when the token is minted), never from the browser.

## 4. Email (M30)
- Status emails already exist (`services/notifications`). Brevo SMTP is configured in `.env.local`.
- `pnpm mail:test --to <address>` checks the login and sends one test message. It prints the server's answer, never a
  secret.
- Supabase Auth emails (password reset) go through the same Brevo SMTP. Locally: `supabase/config.jsonc`
  `auth.email.smtp`. In the cloud: Authentication → SMTP settings (DEPLOYMENT.md).
- A free-mail sender (Gmail) through Brevo may be rewritten or land in spam. Before going live, send from a domain
  verified in Brevo (DKIM, SPF, DMARC).

## 5. Assistant core and chat (M31)
- Module `services/assistant`:
  - facts from `getView`, a system prompt per language;
  - two tools, `get_ticket_status` and `request_callback`;
  - a Gemini REST client using `fetch` (no new package).
- Page `/t/{token}/chat`: pick a language, then chat. Arabic is right to left. History stays in the browser (the last
  12 messages are sent each time); no transcript is stored.

## 6. Live web voice call (M32)
- `/t/{token}/call`: pick a language, then start the call.
- The server makes a `call_sessions` row and an ephemeral token.
- The browser opens a WebSocket to the Live API, sends 16 kHz PCM from an AudioWorklet and plays 24 kHz PCM.
- Tool calls go back to our server; hang-up ends the call, and the server charges the wallet.
- `VoiceProvider.createWebSession` returns a session descriptor. `GeminiLiveProvider` sits beside the simulator.
- Status emails carry "Talk to us" and "Chat with us" links when the assistant is open.

## 7. Milestones
- **M30** Email through Brevo: `mail:test`, Supabase Auth SMTP, `db:env` keeps every variable, docs.
- **M31** Assistant core and chat link.
- **M32** Live web voice call, email links, call log, cost data.

## 8. Environment
- `GEMINI_API_KEY`: server only. Without it the assistant is off and the call page keeps its placeholder.
- `GEMINI_LIVE_MODEL`: default `gemini-4-live`.
- `GEMINI_CHAT_MODEL`: default a Flash-Lite model.
