import { randomUUID } from 'node:crypto';
import { and, desc, eq, isNull } from 'drizzle-orm';
import {
  agentApiKeys,
  businesses,
  callbackRequests,
  callSessions,
  customers,
  notes,
  tickets,
} from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { withActor, type Tx } from '@/server/db/with-actor';
import { ConflictError, ForbiddenError, NotFoundError, UnauthenticatedError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import {
  chargeVoiceInTx,
  getBillingState,
  getEntitlements,
  type Entitlements,
} from '@/server/services/billing';
import * as events from '@/server/services/events';
import { recordAgentNote } from '@/server/services/notes';
import { agentActor, assertCan, can, type ActorContext } from '@/server/services/permissions';
import { getPublicStatusForTicket, type PublicTicketStatus } from '@/server/services/qr';
import { hit } from '@/server/services/ratelimit';
import { getBranding, getVoiceConfig } from '@/server/services/tenancy';
import { formatDateTime } from '@/shared/domain/dates';
import type { CallOutcome } from '@/shared/domain/enums';
import { toE164 } from '@/shared/domain/phone';
import {
  AgentCallbackSchema,
  AgentLookupSchema,
  AgentNoteSchema,
  ApiKeyCreateSchema,
  EndCallSchema,
  SimulateCallSchema,
  StartCallSchema,
  type VoiceConfig,
} from '@/shared/schemas/voice';
import { fmt, STRINGS } from '@/shared/strings/en';
import { hashApiKey, KEY_PATTERN, last4, newApiKey } from './keys';
import { SimulatorVoiceProvider, type CallEvent } from './provider';

/** Who is calling the agent API: the agent actor of the key's business, and the key (for audit rows). */
export interface AgentCaller {
  actor: ActorContext;
  keyId: string;
}

// ---------------------------------------------------------------- gates

/** Refuses when the plan, billing or the business's own switch keeps voice off (Q111). */
/**
 * The phone path (agent API and "simulate a call"): the plan's phone flag (Premium), billing, and the company's
 * own switch (Q111, Q150). The web call on the tracking link does not need the switch: see `isWebCallOpen`.
 */
async function assertVoiceOpen(businessId: string): Promise<void> {
  const ent = await getEntitlements(businessId);
  if (ent.voiceBlocked || !ent.features.phone)
    throw new ForbiddenError('QZ_VOICE_BLOCKED', STRINGS.errors.QZ_VOICE_BLOCKED);
  if (!(await getVoiceConfig(businessId)).enabled) {
    throw new ForbiddenError('QZ_VOICE_OFF', STRINGS.errors.QZ_VOICE_OFF);
  }
}

/**
 * The first step of every agent API request (spec §5.2): the key, its business, the per-key rate limit and,
 * unless the request only ends a call already under way, the plan and block check.
 */
export async function authenticate(
  bearer: string | null,
  options: { requireOpen?: boolean } = {},
): Promise<AgentCaller> {
  const key = bearer?.replace(/^Bearer\s+/i, '').trim() ?? '';
  if (!KEY_PATTERN.test(key)) throw new UnauthenticatedError('QZ_BAD_API_KEY', STRINGS.errors.QZ_BAD_API_KEY);
  const [row] = await withSystem((tx) =>
    tx
      .select({ id: agentApiKeys.id, businessId: agentApiKeys.businessId })
      .from(agentApiKeys)
      .innerJoin(businesses, eq(businesses.id, agentApiKeys.businessId))
      .where(
        and(
          eq(agentApiKeys.keyHash, hashApiKey(key)),
          isNull(agentApiKeys.revokedAt),
          isNull(businesses.deletedAt),
        ),
      ),
  );
  if (!row) throw new UnauthenticatedError('QZ_BAD_API_KEY', STRINGS.errors.QZ_BAD_API_KEY);
  await hit(`agent:${row.id}`, { max: 60, windowSec: 60 });
  if (options.requireOpen !== false) await assertVoiceOpen(row.businessId);
  await withSystem((tx) =>
    tx.update(agentApiKeys).set({ lastUsedAt: new Date() }).where(eq(agentApiKeys.id, row.id)),
  );
  return { actor: agentActor(row.businessId, randomUUID()), keyId: row.id };
}

/** What the agent needs before it speaks: the business name and its voice settings. */
export async function getConfig(
  caller: AgentCaller,
): Promise<{ businessName: string; voice: VoiceConfig; timezone: string }> {
  assertCan(caller.actor, 'agent.lookup');
  const { businessId } = caller.actor;
  const [branding, voice, [row]] = await Promise.all([
    getBranding(businessId),
    getVoiceConfig(businessId),
    withSystem(async (tx) => {
      // Every agent request leaves a row with the key that made it (spec §9).
      await audit.record(tx, caller.actor, 'agent.config', 'business', businessId, undefined, {
        keyId: caller.keyId,
      });
      return tx
        .select({ timezone: businesses.timezone })
        .from(businesses)
        .where(eq(businesses.id, businessId));
    }),
  ]);
  return { businessName: branding.name, voice, timezone: row?.timezone ?? 'UTC' };
}

// ---------------------------------------------------------------- tickets

async function findTicket(tx: Tx, businessId: string, ticketNumber: string) {
  const [row] = await tx
    .select({ id: tickets.id, customerId: tickets.customerId, phone: customers.phoneE164 })
    .from(tickets)
    .innerJoin(customers, eq(customers.id, tickets.customerId))
    .where(
      and(eq(tickets.businessId, businessId), eq(tickets.ticketNumber, ticketNumber.trim().toUpperCase())),
    );
  return row ?? null;
}

export type LookupResult =
  | { verified: false }
  | {
      verified: true;
      ticket: NonNullable<PublicTicketStatus['ticket']> | null;
      notes: { body: string; at: string }[];
    };

/**
 * A verified status lookup (spec §9, Q112): the caller's phone must be the ticket customer's. Every failure
 * looks the same, and the phone is never written down: the audit row keeps the key and the result only.
 */
export async function lookup(caller: AgentCaller, raw: unknown): Promise<LookupResult> {
  const { actor, keyId } = caller;
  assertCan(actor, 'agent.lookup');
  const input = AgentLookupSchema.parse(raw);
  await hit(`agent-lookup:${actor.businessId}:${input.ticketNumber.toUpperCase()}`, {
    max: 5,
    windowSec: 600,
  });

  const found = await withSystem(async (tx) => {
    const [business] = await tx
      .select({ country: businesses.defaultCountry, timezone: businesses.timezone })
      .from(businesses)
      .where(eq(businesses.id, actor.businessId));
    const ticket = await findTicket(tx, actor.businessId, input.ticketNumber);
    const phone = business ? toE164(input.callerPhone, business.country) : null;
    const verified = ticket !== null && phone !== null && phone === ticket.phone;
    await audit.record(
      tx,
      actor,
      'agent.lookup',
      ticket ? 'ticket' : 'business',
      ticket?.id ?? actor.businessId,
      undefined,
      { keyId, verified },
    );
    return verified && ticket && business ? { ticketId: ticket.id, timezone: business.timezone } : null;
  });
  if (!found) return { verified: false };

  const status = await getPublicStatusForTicket(actor.businessId, found.ticketId);
  const rows = await withSystem((tx) =>
    tx
      .select({ id: notes.id, supersedesId: notes.supersedesId, body: notes.body, at: notes.createdAt })
      .from(notes)
      .where(and(eq(notes.ticketId, found.ticketId), eq(notes.isInternal, false)))
      .orderBy(desc(notes.createdAt)),
  );
  const replaced = new Set(rows.map((r) => r.supersedesId));
  return {
    verified: true,
    ticket: status?.ticket ?? null,
    notes: rows
      .filter((r) => !replaced.has(r.id))
      .slice(0, 5)
      .map((r) => ({ body: r.body, at: formatDateTime(r.at, found.timezone) })),
  };
}

/** An internal note from the agent on a ticket (Q113). */
export async function addNote(caller: AgentCaller, ticketNumber: string, raw: unknown): Promise<void> {
  const { actor, keyId } = caller;
  assertCan(actor, 'agent.note');
  const input = AgentNoteSchema.parse(raw);
  await withSystem(async (tx) => {
    const ticket = await findTicket(tx, actor.businessId, ticketNumber);
    if (!ticket) throw new NotFoundError();
    await recordAgentNote(tx, actor, { ticketId: ticket.id, body: input.body, keyId });
  });
}

async function openCallback(
  tx: Tx,
  actor: ActorContext,
  ticket: { id: string; customerId: string },
  input: { preferredTime?: string; note?: string },
  keyId: string | null,
): Promise<boolean> {
  const [open] = await tx
    .select({ id: callbackRequests.id })
    .from(callbackRequests)
    .where(
      and(
        eq(callbackRequests.ticketId, ticket.id),
        eq(callbackRequests.kind, 'callback'),
        eq(callbackRequests.status, 'open'),
      ),
    );
  if (open) return false;
  await tx.insert(callbackRequests).values({
    businessId: actor.businessId,
    ticketId: ticket.id,
    customerId: ticket.customerId,
    source: 'voice',
    preferredTime: input.preferredTime,
    note: input.note,
  });
  await audit.record(tx, actor, 'callback.request', 'ticket', ticket.id, undefined, { keyId });
  await events.emit(tx, actor, 'callback.requested', 'ticket', ticket.id, { ticketId: ticket.id });
  return true;
}

/** The caller wants a person to ring back. One open request per ticket, as on the tracking page (Q113). */
export async function requestCallback(
  caller: AgentCaller,
  ticketNumber: string,
  raw: unknown,
): Promise<{ created: boolean }> {
  const { actor, keyId } = caller;
  assertCan(actor, 'agent.note');
  const input = AgentCallbackSchema.parse(raw);
  return withSystem(async (tx) => {
    const ticket = await findTicket(tx, actor.businessId, ticketNumber);
    if (!ticket) throw new NotFoundError();
    const created = await openCallback(tx, actor, ticket, input, keyId);
    if (!created) {
      await audit.record(tx, actor, 'callback.request', 'ticket', ticket.id, undefined, { keyId, created });
    }
    return { created };
  });
}

// ---------------------------------------------------------------- calls

async function insertCall(
  tx: Tx,
  businessId: string,
  call: {
    provider: string;
    channel: 'phone' | 'web';
    language: 'en' | 'ar' | 'hi';
    callerPhone?: string;
    externalId?: string;
    apiKeyId: string | null;
    /** A call reported after it ended started this long ago. */
    durationSeconds?: number;
  },
): Promise<string> {
  const id = randomUUID();
  await tx.insert(callSessions).values({
    id,
    businessId,
    provider: call.provider,
    externalId: call.externalId,
    channel: call.channel,
    language: call.language,
    callerLast4: last4(call.callerPhone),
    apiKeyId: call.apiKeyId,
    startedAt: new Date(Date.now() - (call.durationSeconds ?? 0) * 1000),
  });
  return id;
}

/**
 * Ends a call and charges it, in one transaction (Q114): the update only matches a call that has not ended,
 * so two requests to end it cannot charge twice.
 */
async function finishCall(
  tx: Tx,
  actor: ActorContext,
  callId: string,
  end: {
    durationSeconds: number;
    outcome: CallOutcome;
    summary?: string;
    ticketNumber?: string;
    verified: boolean;
  },
  keyId: string | null,
): Promise<{ costMinor: number }> {
  const ticket = end.ticketNumber ? await findTicket(tx, actor.businessId, end.ticketNumber) : null;
  const ended = await tx
    .update(callSessions)
    .set({
      endedAt: new Date(),
      durationSeconds: end.durationSeconds,
      outcome: end.outcome,
      summary: end.summary,
      verified: end.verified && ticket !== null,
      ticketId: ticket?.id ?? null,
      customerId: ticket?.customerId ?? null,
    })
    .where(
      and(
        eq(callSessions.id, callId),
        eq(callSessions.businessId, actor.businessId),
        isNull(callSessions.endedAt),
      ),
    )
    .returning({ id: callSessions.id });
  if (ended.length === 0) {
    const [exists] = await tx
      .select({ id: callSessions.id })
      .from(callSessions)
      .where(and(eq(callSessions.id, callId), eq(callSessions.businessId, actor.businessId)));
    if (!exists) throw new NotFoundError();
    throw new ConflictError('QZ_CALL_ENDED', STRINGS.errors.QZ_CALL_ENDED);
  }
  const { costMinor, ledgerId } = await chargeVoiceInTx(tx, actor.businessId, {
    seconds: end.durationSeconds,
    callSessionId: callId,
  });
  await tx.update(callSessions).set({ costMinor, ledgerId }).where(eq(callSessions.id, callId));
  await audit.record(tx, actor, 'call.end', 'call', callId, undefined, {
    keyId,
    outcome: end.outcome,
    durationSeconds: end.durationSeconds,
    costMinor,
  });
  return { costMinor };
}

/** `POST /calls`: a call has started. */
export async function startCall(caller: AgentCaller, raw: unknown): Promise<{ id: string }> {
  const { actor, keyId } = caller;
  assertCan(actor, 'agent.lookup');
  const input = StartCallSchema.parse(raw);
  return withSystem(async (tx) => {
    const id = await insertCall(tx, actor.businessId, { ...input, provider: 'api', apiKeyId: keyId });
    await audit.record(tx, actor, 'call.start', 'call', id, undefined, { keyId, language: input.language });
    return { id };
  });
}

/** `PATCH /calls/{id}`: the call has ended; it is charged now. */
export async function endCall(
  caller: AgentCaller,
  callId: string,
  raw: unknown,
): Promise<{ costMinor: number }> {
  const { actor, keyId } = caller;
  assertCan(actor, 'agent.lookup');
  const input = EndCallSchema.parse(raw);
  if (!/^[0-9a-f-]{36}$/i.test(callId)) throw new NotFoundError();
  return withSystem((tx) => finishCall(tx, actor, callId, input, keyId));
}

/**
 * A finished call reported by a provider (spec §6.8): logged and charged in one go. The simulator uses it,
 * and so will a real provider's webhook.
 */
export async function recordProviderCall(
  businessId: string,
  provider: string,
  event: CallEvent,
): Promise<{ id: string; costMinor: number }> {
  const actor = agentActor(businessId, randomUUID());
  return withSystem(async (tx) => {
    const id = await insertCall(tx, businessId, { ...event, provider, apiKeyId: null });
    const ticket = event.ticketNumber ? await findTicket(tx, businessId, event.ticketNumber) : null;
    if (ticket && event.outcome === 'callback_requested') {
      await openCallback(tx, actor, ticket, { note: event.summary }, null);
    }
    if (ticket && event.outcome === 'note_added' && event.summary) {
      await recordAgentNote(tx, actor, { ticketId: ticket.id, body: event.summary, keyId: null });
    }
    const { costMinor } = await finishCall(tx, actor, id, event, null);
    return { id, costMinor };
  });
}

/** "Simulate a call" (spec §9): the same path as a provider's report, so the balance and blocks change live. */
export async function simulateCall(
  actor: ActorContext,
  raw: unknown,
): Promise<{ id: string; costMinor: number }> {
  assertCan(actor, 'voice.manage');
  const input = SimulateCallSchema.parse(raw);
  await assertVoiceOpen(actor.businessId);
  const callerPhone = input.ticketNumber
    ? await withSystem(async (tx) => (await findTicket(tx, actor.businessId, input.ticketNumber!))?.phone)
    : undefined;
  const durationSeconds = Math.round(input.minutes * 60);
  const summary =
    input.outcome === 'note_added' || input.outcome === 'callback_requested'
      ? fmt(STRINGS.voice.simulatedNote, {
          language: STRINGS.language[input.language],
          minutes: input.minutes,
        })
      : undefined;
  const request = new Request('http://simulator.local/webhook', {
    method: 'POST',
    body: JSON.stringify({
      type: 'call.ended',
      externalId: `sim-${randomUUID()}`,
      channel: 'phone',
      language: input.language,
      durationSeconds,
      outcome: input.outcome,
      summary,
      ticketNumber: input.ticketNumber,
      verified: input.verified && callerPhone !== undefined,
      callerPhone,
    } satisfies CallEvent),
  });
  const event = await SimulatorVoiceProvider.parseWebhook(request);
  const result = await recordProviderCall(actor.businessId, SimulatorVoiceProvider.key, event);
  await withActor(actor, (tx) =>
    audit.record(tx, actor, 'voice.simulate', 'call', result.id, undefined, { costMinor: result.costMinor }),
  );
  return result;
}

// ---------------------------------------------------------------- staff screens

export interface CallRow {
  id: string;
  provider: string;
  channel: 'phone' | 'web';
  language: 'en' | 'ar' | 'hi';
  callerLast4: string | null;
  ticketId: string | null;
  ticketNumber: string | null;
  verified: boolean;
  startedAt: Date;
  durationSeconds: number | null;
  outcome: CallOutcome | null;
  summary: string | null;
  costMinor: number | null;
}

export async function listCalls(actor: ActorContext, limit = 50): Promise<CallRow[]> {
  assertCan(actor, 'voice.read');
  const rows = await withActor(actor, (tx) =>
    tx
      .select({
        id: callSessions.id,
        provider: callSessions.provider,
        channel: callSessions.channel,
        language: callSessions.language,
        callerLast4: callSessions.callerLast4,
        ticketId: callSessions.ticketId,
        ticketNumber: tickets.ticketNumber,
        verified: callSessions.verified,
        startedAt: callSessions.startedAt,
        durationSeconds: callSessions.durationSeconds,
        outcome: callSessions.outcome,
        summary: callSessions.summary,
        costMinor: callSessions.costMinor,
      })
      .from(callSessions)
      .leftJoin(tickets, eq(tickets.id, callSessions.ticketId))
      .where(eq(callSessions.businessId, actor.businessId))
      .orderBy(desc(callSessions.startedAt))
      .limit(limit),
  );
  return rows as CallRow[];
}

export interface ApiKeyRow {
  id: string;
  name: string;
  keyPrefix: string;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}

export async function listApiKeys(actor: ActorContext): Promise<ApiKeyRow[]> {
  assertCan(actor, 'voice.manage');
  return withActor(actor, (tx) =>
    tx
      .select({
        id: agentApiKeys.id,
        name: agentApiKeys.name,
        keyPrefix: agentApiKeys.keyPrefix,
        lastUsedAt: agentApiKeys.lastUsedAt,
        revokedAt: agentApiKeys.revokedAt,
        createdAt: agentApiKeys.createdAt,
      })
      .from(agentApiKeys)
      .where(eq(agentApiKeys.businessId, actor.businessId))
      .orderBy(desc(agentApiKeys.createdAt)),
  );
}

/** Makes a key and returns it once; only its hash is kept. */
export async function createApiKey(actor: ActorContext, raw: unknown): Promise<{ id: string; key: string }> {
  assertCan(actor, 'voice.manage');
  const input = ApiKeyCreateSchema.parse(raw);
  const { key, prefix, hash } = newApiKey();
  const id = randomUUID();
  await withSystem(async (tx) => {
    await tx.insert(agentApiKeys).values({
      id,
      businessId: actor.businessId,
      name: input.name,
      keyPrefix: prefix,
      keyHash: hash,
      createdBy: actor.userId,
    });
    await audit.record(tx, actor, 'api_key.create', 'api_key', id, undefined, { name: input.name, prefix });
  });
  return { id, key };
}

export async function revokeApiKey(actor: ActorContext, keyId: string): Promise<void> {
  assertCan(actor, 'voice.manage');
  await withSystem(async (tx) => {
    const rows = await tx
      .update(agentApiKeys)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(agentApiKeys.id, keyId),
          eq(agentApiKeys.businessId, actor.businessId),
          isNull(agentApiKeys.revokedAt),
        ),
      )
      .returning({ id: agentApiKeys.id });
    if (rows.length === 0) throw new NotFoundError();
    await audit.record(tx, actor, 'api_key.revoke', 'api_key', keyId);
  });
}

export interface VoiceOverview {
  entitlements: Entitlements;
  config: VoiceConfig;
  /** True when the agent API would answer now. */
  open: boolean;
  /** The plan's currency: calls are charged in it. */
  currency: string;
}

/** What the voice screen shows at the top: plan, block and switch. */
export async function getVoiceOverview(actor: ActorContext): Promise<VoiceOverview> {
  if (!can(actor, 'voice.manage')) assertCan(actor, 'voice.read');
  const [{ entitlements, subscription }, config] = await Promise.all([
    getBillingState(actor.businessId),
    getVoiceConfig(actor.businessId),
  ]);
  return {
    entitlements,
    config,
    open: !entitlements.voiceBlocked && entitlements.features.phone && config.enabled,
    currency: subscription?.currency ?? 'AED',
  };
}

/**
 * True when the customer's tracking page may offer a call in the browser (Q116): the plan includes it (Standard
 * and up) and billing does not block it. The company's phone switch does not apply (Q150).
 */
export async function isWebCallOpen(businessId: string): Promise<boolean> {
  return !(await getEntitlements(businessId)).voiceBlocked;
}
