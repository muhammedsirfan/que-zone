# voice

The AI voice agent, everything short of a real provider (spec §5.2, §6.6, §6.8, §9; M21).

**Public functions:** staff screens take `ActorContext` first (`listCalls`, `listApiKeys`, `createApiKey`,
`revokeApiKey`, `simulateCall`, `getVoiceOverview`); agent API functions take the `AgentCaller` that
`authenticate(bearer)` returns (`getConfig`, `lookup`, `addNote`, `requestCallback`, `startCall`, `endCall`).

**Tables owned:** `agent_api_keys`, `call_sessions`; writes `callback_requests` (source `voice`).

- The agent is `agentActor` (Q109): no user, only `agent.lookup` and `agent.note`. Its work runs with
  `withSystem`, always filtered by the key's business (Q110). Staff read keys and calls through RLS.
- Every agent request: key hash lookup, 60 requests a minute per key, then the plan's `phone` flag (Premium),
  billing block and the business's on/off switch (Q111, Q150). `isWebCallOpen` (the tracking link's call) needs
  only the plan's `voice` flag and billing: the switch governs phone calls only. Ending a call skips the block check so a call under way is still charged.
- A lookup is verified only when the caller's phone is the ticket customer's (Q112); the phone is never stored
  or logged, a call keeps its last four digits (Q114).
- `finishCall` marks a call ended and charges it (`billing.chargeVoiceInTx`) in one transaction.
- `VoiceProvider` with `SimulatorVoiceProvider`; `recordProviderCall` is the path a provider webhook will use.

**Events:** emits `callback.requested`, `note.added`.
