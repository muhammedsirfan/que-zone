import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { POST as postCallback } from '@/app/api/v1/agent/tickets/[number]/callbacks/route';
import { POST as postNote } from '@/app/api/v1/agent/tickets/[number]/notes/route';
import { PATCH as patchCall } from '@/app/api/v1/agent/calls/[id]/route';
import { POST as postCall } from '@/app/api/v1/agent/calls/route';
import { GET as getConfigRoute } from '@/app/api/v1/agent/config/route';
import { POST as postLookup } from '@/app/api/v1/agent/lookup/route';
import { withSystem } from '@/server/db/system';
import * as s from '@/server/db/schema';
import {
  getEntitlements,
  listPlans,
  startSubscription,
  suspend,
  topUpByPlatform,
  type Plan,
} from '@/server/services/billing';
import { makePlatformContext, saveVoiceSettings } from '@/server/services/tenancy';
import { listOpenCallbacks } from '@/server/services/tracking';
import {
  createApiKey,
  getVoiceOverview,
  listApiKeys,
  listCalls,
  revokeApiKey,
  simulateCall,
} from '@/server/services/voice';
import { makeBusiness, makeUser, meteredPlanId, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';

/** M21: voice settings, API keys, the agent API, metering into the wallet, the simulator. */
const platform = makePlatformContext(randomUUID());
let voicePlan: Plan;
let starterPlan: Plan;

beforeAll(async () => {
  // Metering is checked on a plan with nothing included (M34).
  await meteredPlanId();
  const plans = await listPlans();
  voicePlan = plans.find((p) => p.key === 'test_metered')!;
  starterPlan = plans.find((p) => p.key === 'basic')!;
});

const VOICE_ON = { enabled: 'on', lang_en: 'on', lang_ar: 'on', greeting_en: 'Hello' };

interface Company {
  businessId: string;
  admin: TestUser;
  key: string;
  ticket: { id: string; number: string; phone: string };
}

/** A company on the voice plan with money in the wallet, voice on, a key and one ticket. */
async function company(options: { plan?: () => Plan; topUp?: number } = {}): Promise<Company> {
  const businessId = await makeBusiness();
  const admin = await makeUser(businessId, 'admin');
  const plan = (options.plan ?? (() => voicePlan))();
  await startSubscription(platform, businessId, { planId: plan.id, bandId: plan.bands[0]!.id, trialDays: 0 });
  if (options.topUp !== 0) await topUpByPlatform(platform, businessId, { amount: options.topUp ?? 100 });
  await saveVoiceSettings(admin.actor, VOICE_ON);
  const { key } = await createApiKey(admin.actor, { name: 'Provider' });
  const local = String(Math.floor(1_000_000 + Math.random() * 8_999_999));
  const phone = `+97150${local}`;
  const [customer] = await withSystem((tx) =>
    tx
      .insert(s.customers)
      .values({ businessId, fullName: 'Caller', phoneE164: phone })
      .returning({ id: s.customers.id }),
  );
  const ticket = await makeTicket(businessId, { customerId: customer!.id });
  const [row] = await rawSql<{ ticket_number: string }>(
    sql`select ticket_number from tickets where id = ${ticket.id}`,
  );
  return { businessId, admin, key, ticket: { id: ticket.id, number: row!.ticket_number, phone } };
}

function call(key: string | null, body?: unknown, method = 'POST'): Request {
  return new Request('http://localhost/api/v1/agent', {
    method,
    headers: { ...(key ? { authorization: `Bearer ${key}` } : {}), 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const params = <T extends Record<string, string>>(value: T) => ({ params: Promise.resolve(value) });

/** Answers are checked field by field, so the body is typed loosely on purpose. */
type Body = { ok: boolean; data?: any; error?: { code: string } }; // eslint-disable-line @typescript-eslint/no-explicit-any

async function json(response: Response) {
  return { status: response.status, body: (await response.json()) as Body };
}

describe('agent API keys', () => {
  it('shows a key once, keeps only its hash, and refuses it once switched off', async () => {
    const c = await company();
    const [stored] = await rawSql<{ key_hash: string; key_prefix: string }>(
      sql`select key_hash, key_prefix from agent_api_keys where business_id = ${c.businessId}`,
    );
    expect(stored!.key_hash).not.toContain(c.key);
    expect(c.key.startsWith(stored!.key_prefix)).toBe(true);

    expect((await json(await getConfigRoute(call(c.key)))).status).toBe(200);
    const configAudit = await rawSql<{ n: number }>(
      sql`select count(*)::int as n from audit_log
          where business_id = ${c.businessId} and action = 'agent.config' and after->>'keyId' is not null`,
    );
    expect(configAudit[0]!.n).toBe(1);
    const [listed] = await listApiKeys(c.admin.actor);
    expect(listed!.lastUsedAt).not.toBeNull();

    await revokeApiKey(c.admin.actor, listed!.id);
    const refused = await json(await getConfigRoute(call(c.key)));
    expect(refused.status).toBe(401);
    expect(refused.body.error?.code).toBe('QZ_BAD_API_KEY');
    expect((await json(await getConfigRoute(call(null)))).status).toBe(401);
    expect((await json(await getConfigRoute(call('qz_not-a-real-key-000000000000000000')))).status).toBe(401);
  });

  it('only voice.manage may make keys', async () => {
    const c = await company();
    const manager = await makeUser(c.businessId, 'manager');
    await expect(createApiKey(manager.actor, { name: 'x' })).rejects.toThrow();
    // A manager may read the call log.
    await expect(listCalls(manager.actor)).resolves.toEqual([]);
  });
});

describe('agent lookup', () => {
  it('answers only when the phone matches, and writes an audit row without the phone', async () => {
    const c = await company();
    const local = c.ticket.phone.replace('+971', '0');
    const ok = await json(
      await postLookup(call(c.key, { ticketNumber: c.ticket.number.toLowerCase(), callerPhone: local })),
    );
    expect(ok.status).toBe(200);
    expect(ok.body.data.verified).toBe(true);
    expect(ok.body.data.ticket.ticketNumber).toBe(c.ticket.number);
    expect(ok.body.data.ticket.stagePublicLabel).toBeTruthy();

    const wrong = await json(
      await postLookup(call(c.key, { ticketNumber: c.ticket.number, callerPhone: '+971509999999' })),
    );
    expect(wrong.body.data).toEqual({ verified: false });
    const missing = await json(
      await postLookup(call(c.key, { ticketNumber: 'NOPE-1', callerPhone: c.ticket.phone })),
    );
    expect(missing.body.data).toEqual({ verified: false });

    const audit = await rawSql<{ actor_type: string; after: unknown }>(
      sql`select actor_type, after from audit_log where business_id = ${c.businessId} and action = 'agent.lookup'`,
    );
    expect(audit).toHaveLength(3);
    expect(audit.every((r) => r.actor_type === 'agent')).toBe(true);
    expect(JSON.stringify(audit)).not.toContain(c.ticket.phone.slice(-7));
  });

  it('limits lookups of one ticket number', async () => {
    const c = await company();
    const body = { ticketNumber: c.ticket.number, callerPhone: '+971509999999' };
    for (let i = 0; i < 5; i++) await postLookup(call(c.key, body));
    expect((await postLookup(call(c.key, body))).status).toBe(429);
  });
});

describe('agent notes and callbacks', () => {
  it('adds an internal agent note and one open callback per ticket', async () => {
    const c = await company();
    const p = params({ number: c.ticket.number });
    expect((await postNote(call(c.key, { body: 'Customer asked about the screen.' }), p)).status).toBe(200);
    const notes = await rawSql<{ is_internal: boolean; author_type: string }>(
      sql`select is_internal, author_type from notes where ticket_id = ${c.ticket.id}`,
    );
    expect(notes).toEqual([{ is_internal: true, author_type: 'agent' }]);

    const first = await json(await postCallback(call(c.key, { preferredTime: 'after 5pm' }), p));
    expect(first.body.data).toEqual({ created: true });
    const second = await json(await postCallback(call(c.key, {}), p));
    expect(second.body.data).toEqual({ created: false });
    // Every agent request leaves an audit row carrying the key (spec §9).
    const keyId = (await listApiKeys(c.admin.actor))[0]!.id;
    const rows = await rawSql<{ action: string; key: string | null }>(
      sql`select action, after->>'keyId' as key from audit_log
          where business_id = ${c.businessId} and actor_type = 'agent' order by occurred_at`,
    );
    expect(rows.map((r) => r.action)).toEqual(['note.add', 'callback.request', 'callback.request']);
    expect(rows.every((r) => r.key === keyId)).toBe(true);
    const queue = await listOpenCallbacks(c.admin.actor);
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({
      source: 'voice',
      preferredTime: 'after 5pm',
      ticketNumber: c.ticket.number,
    });

    const unknown = await postNote(call(c.key, { body: 'x' }), params({ number: 'NOPE-1' }));
    expect(unknown.status).toBe(404);
  });
});

describe('calls and metering', () => {
  it('starts a call, ends it, charges every started minute once, and keeps only the last four digits', async () => {
    const c = await company({ topUp: 100 });
    const started = await json(
      await postCall(call(c.key, { language: 'ar', callerPhone: c.ticket.phone, externalId: 'ext-1' })),
    );
    expect(started.status).toBe(200);
    const id = started.body.data.id as string;
    const end = {
      durationSeconds: 125,
      outcome: 'status_given',
      ticketNumber: c.ticket.number,
      verified: true,
    };
    const [one, two] = await Promise.all([
      patchCall(call(c.key, end, 'PATCH'), params({ id })),
      patchCall(call(c.key, end, 'PATCH'), params({ id })),
    ]);
    expect([one.status, two.status].sort()).toEqual([200, 409]);

    const [row] = await rawSql<{
      caller_last4: string;
      cost_minor: number;
      ledger_id: string;
      ticket_id: string;
    }>(sql`select caller_last4, cost_minor, ledger_id, ticket_id from call_sessions where id = ${id}`);
    expect(row!.caller_last4).toBe(c.ticket.phone.slice(-4));
    expect(row!.ticket_id).toBe(c.ticket.id);
    const [sub] = await rawSql<{ rate: number }>(
      sql`select voice_rate_minor_per_min as rate from subscriptions where business_id = ${c.businessId}`,
    );
    // 125 seconds is three started minutes (Q70).
    expect(Number(row!.cost_minor)).toBe(3 * sub!.rate);
    const ledger = await rawSql<{ kind: string; call_session_id: string }>(
      sql`select kind, call_session_id from wallet_ledger where business_id = ${c.businessId} and kind = 'call_charge'`,
    );
    expect(ledger).toEqual([{ kind: 'call_charge', call_session_id: id }]);
    const callAudit = await rawSql<{ action: string; key: string | null }>(
      sql`select action, after->>'keyId' as key from audit_log
          where business_id = ${c.businessId} and action in ('call.start', 'call.end')`,
    );
    expect(callAudit.map((r) => r.action).sort()).toEqual(['call.end', 'call.start']);
    expect(callAudit.every((r) => r.key !== null)).toBe(true);
    const ent = await getEntitlements(c.businessId);
    expect(ent.balanceMinor).toBe(10_000 - Number(row!.cost_minor));
    const raw = await rawSql<{ n: number }>(
      sql`select count(*)::int as n from call_sessions where business_id = ${c.businessId}
          and (summary like ${'%' + c.ticket.phone + '%'} or external_id = ${c.ticket.phone})`,
    );
    expect(raw[0]!.n).toBe(0);
  });

  it('blocks the agent once the prepaid wallet is used up, but still ends a call under way', async () => {
    const c = await company({ topUp: 1 });
    const id = (await json(await postCall(call(c.key, {})))).body.data.id as string;
    const ended = await patchCall(
      call(c.key, { durationSeconds: 600, outcome: 'status_given' }, 'PATCH'),
      params({ id }),
    );
    expect(ended.status).toBe(200);
    expect((await getEntitlements(c.businessId)).voiceBlocked).toBe(true);
    const refused = await json(await postCall(call(c.key, {})));
    expect(refused.status).toBe(403);
    expect(refused.body.error?.code).toBe('QZ_VOICE_BLOCKED');
    expect((await getVoiceOverview(c.admin.actor)).open).toBe(false);
  });

  it('refuses a business on Starter, a suspended one, and one that switched voice off', async () => {
    const starter = await company({ plan: () => starterPlan, topUp: 0 });
    expect((await json(await getConfigRoute(call(starter.key)))).body.error?.code).toBe('QZ_VOICE_BLOCKED');

    const suspended = await company();
    await suspend(platform, suspended.businessId);
    expect((await getConfigRoute(call(suspended.key))).status).toBe(403);

    const off = await company();
    await saveVoiceSettings(off.admin.actor, { lang_en: 'on' });
    expect((await json(await getConfigRoute(call(off.key)))).body.error?.code).toBe('QZ_VOICE_OFF');
  });

  it('a key of one business never reaches another business ticket', async () => {
    const a = await company();
    const b = await company();
    // Fixture ticket numbers repeat across businesses, so A's key finds A's own ticket of that number.
    const lookup = await json(
      await postLookup(call(a.key, { ticketNumber: b.ticket.number, callerPhone: b.ticket.phone })),
    );
    expect(lookup.body.data).toEqual({ verified: false });
    await postNote(call(a.key, { body: 'For A only' }), params({ number: b.ticket.number }));
    const bNotes = await rawSql<{ n: number }>(
      sql`select count(*)::int as n from notes where business_id = ${b.businessId}`,
    );
    expect(bNotes[0]!.n).toBe(0);
  });
});

describe('simulator', () => {
  it('runs the same path: logs, charges, adds the note and the callback', async () => {
    const c = await company({ topUp: 100 });
    const before = (await getEntitlements(c.businessId)).balanceMinor;
    await simulateCall(c.admin.actor, {
      language: 'hi',
      minutes: '6',
      outcome: 'callback_requested',
      ticketNumber: c.ticket.number,
      verified: 'on',
    });
    const [logged] = await listCalls(c.admin.actor);
    expect(logged).toMatchObject({
      provider: 'simulator',
      language: 'hi',
      durationSeconds: 360,
      outcome: 'callback_requested',
      verified: true,
      ticketNumber: c.ticket.number,
      callerLast4: c.ticket.phone.slice(-4),
    });
    expect((await getEntitlements(c.businessId)).balanceMinor).toBe(before - logged!.costMinor!);
    expect(await listOpenCallbacks(c.admin.actor)).toHaveLength(1);
  });

  it('refuses when voice is blocked, and a manager may not run it', async () => {
    const c = await company({ topUp: 0 });
    await expect(
      simulateCall(c.admin.actor, { language: 'en', minutes: '1', outcome: 'status_given' }),
    ).rejects.toMatchObject({ code: 'QZ_VOICE_BLOCKED' });
    const manager = await makeUser(c.businessId, 'manager');
    await expect(
      simulateCall(manager.actor, { language: 'en', minutes: '1', outcome: 'status_given' }),
    ).rejects.toThrow();
  });
});

describe('voice settings', () => {
  it('saves only the voice part of the settings and needs a language', async () => {
    const c = await company();
    const [before] = await rawSql<{ settings: { vocabulary: unknown } }>(
      sql`select settings from businesses where id = ${c.businessId}`,
    );
    await saveVoiceSettings(c.admin.actor, { ...VOICE_ON, open_0: '09:00', close_0: '18:00' });
    const [after] = await rawSql<{ settings: { voice: { hours: unknown }; vocabulary: unknown } }>(
      sql`select settings from businesses where id = ${c.businessId}`,
    );
    expect(after!.settings.voice.hours).toEqual([{ day: 0, open: '09:00', close: '18:00' }]);
    expect(after!.settings.vocabulary).toEqual(before!.settings.vocabulary);
    await expect(saveVoiceSettings(c.admin.actor, { enabled: 'on' })).rejects.toThrow();
    await expect(
      saveVoiceSettings(c.admin.actor, { ...VOICE_ON, open_1: '18:00', close_1: '09:00' }),
    ).rejects.toThrow();
  });
});
