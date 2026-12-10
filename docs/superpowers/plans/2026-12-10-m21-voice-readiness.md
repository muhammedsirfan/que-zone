# M21: Voice readiness

Design: `docs/superpowers/specs/2026-12-09-commercial-platform-design.md` §5.2 (agent API), §5.3, §6.6, §6.8,
§7, §8 (Voice, tracking page), §9 (Billing, Agent API, Simulate call). Branch `m14-commercial`. No real voice
provider: everything up to the provider adapter is built and tested.

## Decisions (to PLAN §16)
- Q109 The agent is not a database role. `agentActor(businessId, keyId)` (like `customerActor`) carries only
  `agent.lookup` and `agent.note`; it has no membership, never counts as staff and never appears in role lists.
  The default admin role does not get the `agent.*` keys.
- Q110 Agent API work runs in `services/voice` with `withSystem`, filtered by the key's business, after the key,
  plan and block checks (like tracking, Q87). Staff screens read `call_sessions` and `agent_api_keys` through RLS
  (select own business); every write goes through `services/voice` (like billing, Q102).
- Q111 Voice is off until the admin switches it on (`settings.voice.enabled`, default false). The agent API and
  the simulator refuse with `QZ_VOICE_OFF` when it is off, the plan has no voice, or billing blocks voice
  (`QZ_VOICE_BLOCKED`, which covers suspension and an empty wallet).
- Q112 A lookup is verified only when the caller's phone (normalised with the business's default country)
  equals the ticket customer's phone. Any failure answers `not_verified` with no detail. Rate limit 5 lookups
  per ticket number per 10 minutes and 60 calls per key per minute.
- Q113 An agent note is internal (PLAN §14); staff can share it by adding a customer note. A callback from the
  agent uses source `voice`; one open request per ticket, as on the tracking page.
- Q114 A call is charged once, when it ends (`PATCH /calls/{id}`), through `billing.chargeVoice`; ending again is
  refused. The cost and ledger row are stored on the call. No raw phone is stored: `caller_last4` only.
- Q115 There is no provider webhook route yet: a real provider's webhook needs its own signature check. The
  `VoiceProvider` interface and `SimulatorVoiceProvider` are built; the simulator runs the same start and end
  path as the API.
- Q116 The web-call page `/t/{token}/call` is a placeholder ("calls in the browser are coming"), linked from the
  tracking page only when voice is on and not blocked.
- Q117 Screens: `/admin/voice` (voice.read or voice.manage: settings, API keys, simulator, call log) and
  `/callbacks` queue (callback.manage), reached from the Admin page and the dashboard. Hours are seven
  open/close rows; an empty row is closed. The agent reads them from `GET /agent/config`.

## Steps
1. Schema: `agent_api_keys`, `call_sessions` (composite FKs to tickets and customers; unique `(id,
   business_id)`); `wallet_ledger.call_session_id` gets its composite FK. RLS select own business, no write
   grants; fillTables rows. Permissions `voice.manage`, `voice.read`, `callback.manage`, `agent.lookup`,
   `agent.note` (catalog + existing roles by migration; AT3 matrix). `settings.voice` Zod.
2. `services/voice`: keys (create shows once, revoke, `authenticate` by sha256 hash), settings, `getConfig`,
   `lookup`, `addNote`, `requestCallback`, `startCall`, `endCall` (charge), `listCalls`, `simulateCall`,
   `VoiceProvider` + `SimulatorVoiceProvider`. `notes` gets a tx-taking `recordAgentNote`; `tracking` gets
   `listOpenCallbacks`.
3. Agent API `/api/v1/agent/{config,lookup,tickets/[number]/notes,tickets/[number]/callbacks,calls,calls/[id]}`
   with `respondAgent` (Bearer key, 401 on a bad or revoked key, per-key rate limit).
4. Screens: `/admin/voice`, `/callbacks`, dashboard "callbacks waiting" link, tracking page link and
   `/t/[token]/call` placeholder.
5. Seed: voice on for laptops and mobile, one API key each, 40+ simulated calls in en/ar/hi backdated.
6. Tests: key hashing and caller last4 (unit); agent API flow, wrong phone, revoked key, Starter refused,
   suspended refused, metering into the wallet, block after the wallet empties, cross-tenant (integration).
