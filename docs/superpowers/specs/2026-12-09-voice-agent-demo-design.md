# Voice agent demo (ElevenLabs): design

Status: draft, waiting for user approval. Throwaway prototype for a demo; the production version will be rebuilt on the company's template. Not a PLAN milestone (PLAN R12: the user asked for it, so it is treated as a demo branch, not an M-number).

## Intent
Show how a voice agent answers customer enquiries on behalf of staff. The customer opens their ticket link, picks a language first, then talks to an ElevenLabs agent that answers from the ticket's public status. Choosing the language first means the agent never has to guess what is being spoken.

## Goals
- A "Talk to us" panel on the customer status page `/t/[token]`.
- Language picker first: English, हिन्दी, العربية. Agent greeting and speech follow the pick.
- The agent says it is an AI, answers only from public ticket data and business contact details, and offers the business phone number when it cannot help.
- Works reliably on stage with the seeded demo tickets.

## Non-goals
- No email link, no email provider, no phone calls, no caller verification (the ticket link is the proof), no saved transcripts or notes, no cost tracking, no draft tickets, no callback logging.
- Not production code. Nothing is merged to `main`. No other changes to `docs/SRS.md` §7.

## Anti-goals
- The agent must never read internal notes, other tickets or invented dates/prices.
- The API key must never reach the browser.
- A broken voice service must not break the status page.

## Approaches considered
- A. Public agent, browser connects with the agent ID only: least code, but anyone with the ID can spend minutes and our server checks nothing.
- **B. Private agent, our server issues a signed session (chosen):** the server checks the QR token, reads the public status, asks ElevenLabs for a signed URL with the API key, and the browser connects with that. Same shape as the production design.
- C. Agent calls our API during the call (server tool): needs a public tunnel to localhost; too heavy for a demo.

## Design (B)
1. **Panel** on `/t/[token]` (client component, strings in `STRINGS`): three language buttons, then a Start/End call control with a live "listening / speaking" state and a text fallback line with the business phone if the call cannot connect.
2. **Route** `POST /api/v1/voice/session` (body: `token`, `language`; Zod schema in `src/shared/schemas`). It resolves the token, calls `qr.getPublicStatus`, and returns a signed URL plus dynamic variables (business name, ticket number, stage, on-hold text, expected date, item, business phone) and the language. It is rate-limited through `services/ratelimit` and returns the standard `{ ok, data }` shape. Any failure returns a clean error; the panel shows the phone fallback.
3. **Client** uses ElevenLabs's React SDK (`@elevenlabs/react`) with `startSession({ signedUrl, dynamicVariables, overrides: { agent: { language, firstMessage } } })`. The greeting per language lives in `STRINGS`.
4. **Env:** `ELEVENLABS_API_KEY` and `ELEVENLABS_AGENT_ID` in `.env.example` (placeholders) and validated in `src/server/env.ts`. The feature is hidden when they are unset.
5. **Security headers:** allow microphone for this page and `connect-src`/media to ElevenLabs hosts in `src/server/security/csp.ts` and `src/proxy.ts`. Exact hosts to be read from the current ElevenLabs docs at build time.
6. **Agent setup (done by the user in ElevenLabs):** private agent with authentication on, languages en/hi/ar, language and first-message overrides enabled, a voice per language, and a prompt I write (AI disclosure, answer only from the variables, short answers, repeat ticket number back, offer the phone number when unsure). Setup steps go in `docs/VOICE-DEMO.md`.

## Constraints
- CLAUDE.md rules apply: no `console.*`, no literal TSX strings, no secrets in the repo, no raw phone in logs, Zod on both sides.
- One new dependency (`@elevenlabs/react`), pinned to the version current at install. User approves it with this doc.
- Needs an ElevenLabs account, an agent and an API key; the demo uses their minutes.

## Left to the builder
Exact panel layout, the text of the prompt and greetings, the exact header hosts, and the choice of demo ticket (a seeded `laptops` ticket).

## Verification
Typecheck, lint, `pnpm test`, a unit test for the session schema and route (bad token, bad language, rate limit), then a manual call in each language against the real agent. E2E and int tests are not re-run (demo branch).
