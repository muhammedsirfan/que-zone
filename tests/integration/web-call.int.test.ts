import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { POST as endRoute } from '@/app/(public)/t/[token]/call/end/route';
import { endWebCall, GEMINI_BASE, startWebCall, webCallTool } from '@/server/services/assistant';
import { listPlans, startSubscription, topUpByPlatform, type Plan } from '@/server/services/billing';
import { getTrackingUrl } from '@/server/services/qr';
import { makePlatformContext, saveVoiceSettings } from '@/server/services/tenancy';
import { closeAbandonedWebCalls, listCalls, type VoiceProvider } from '@/server/services/voice';
import { makeBusiness, makeUser, meteredPlanId, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';

/** M32: live web calls. Google is replaced: by a stand-in provider, or by a scripted `fetch`. */
const platform = makePlatformContext(randomUUID());
let voicePlan: Plan;

beforeAll(async () => {
  // Metering is checked on a plan with nothing included (M34).
  await meteredPlanId();
  voicePlan = (await listPlans()).find((p) => p.key === 'test_metered')!;
});

afterEach(() => {
  vi.restoreAllMocks();
});

interface Company {
  businessId: string;
  admin: TestUser;
  ticketId: string;
  token: string;
}

async function company(): Promise<Company> {
  const businessId = await makeBusiness();
  const admin = await makeUser(businessId, 'admin');
  await startSubscription(platform, businessId, {
    planId: voicePlan.id,
    bandId: voicePlan.bands[0]!.id,
    trialDays: 0,
  });
  await topUpByPlatform(platform, businessId, { amount: 100 });
  await saveVoiceSettings(admin.actor, { enabled: 'on', lang_en: 'on', lang_hi: 'on' });
  const { id } = await makeTicket(businessId);
  const token = (await getTrackingUrl(admin.actor, id))!.split('/t/')[1]!;
  return { businessId, admin, ticketId: id, token };
}

/** Records what it was asked for and hands out a pretend socket address. */
function fakeProvider() {
  const seen: Parameters<VoiceProvider['createWebSession']>[0][] = [];
  const provider: VoiceProvider = {
    key: 'fake-live',
    async createWebSession(input) {
      seen.push(input);
      return {
        provider: 'fake-live',
        url: 'wss://example.test/live?access_token=t',
        model: 'm',
        maxSeconds: input.maxSeconds,
      };
    },
    async parseWebhook() {
      throw new Error('not used');
    },
  };
  return { provider, seen };
}

/** Moves a call's start back, as if it had been running that long. */
async function age(callId: string, seconds: number) {
  await rawSql(
    sql`update call_sessions set started_at = now() - make_interval(secs => ${seconds}) where id = ${callId}`,
  );
}

async function callRow(callId: string) {
  const [row] = await rawSql<{
    ended_at: Date | null;
    duration_seconds: number | null;
    cost_minor: number | null;
    outcome: string | null;
    provider_usage: unknown;
    ticket_id: string;
    verified: boolean;
  }>(sql`select * from call_sessions where id = ${callId}`);
  return row!;
}

describe('web call', () => {
  it('starts with the voice prompt and tools, runs tools for its own ticket, and charges by the server clock', async () => {
    const c = await company();
    const { provider, seen } = fakeProvider();
    const session = await startWebCall(c.token, { language: 'hi' }, provider);
    expect(session).toMatchObject({ url: 'wss://example.test/live?access_token=t', maxSeconds: 600 });
    expect(seen[0]!.language).toBe('hi');
    expect(seen[0]!.systemInstruction).toContain('Devanagari');
    expect(seen[0]!.systemInstruction).toContain('speaking on a call');
    expect(JSON.stringify(seen[0]!.tools)).toContain('request_callback');

    const status = await webCallTool(c.token, session.callId, 'get_ticket_status', {});
    expect(status).toHaveProperty('facts');

    await age(session.callId, 125);
    const usage = { promptTokenCount: 900, responseTokenCount: 3000 };
    const ended = await endWebCall(c.token, session.callId, usage);
    expect(ended.durationSeconds).toBeGreaterThanOrEqual(125);
    expect(ended.durationSeconds).toBeLessThan(140);
    expect(ended.costMinor).toBeGreaterThan(0);

    const row = await callRow(session.callId);
    expect(row).toMatchObject({ ticket_id: c.ticketId, verified: true, outcome: 'status_given' });
    expect(row.provider_usage).toEqual(usage);
    const [listed] = await listCalls(c.admin.actor);
    expect(listed).toMatchObject({ channel: 'web', id: session.callId });

    // Ended once, charged once; tools stop with the call.
    await expect(endWebCall(c.token, session.callId, null)).rejects.toMatchObject({ code: 'QZ_CALL_ENDED' });
    await expect(webCallTool(c.token, session.callId, 'get_ticket_status', {})).rejects.toMatchObject({
      code: 'QZ_NOT_FOUND',
    });
  });

  it('never charges more than the 10-minute cap, and records a callback booked during the call', async () => {
    const c = await company();
    const { provider } = fakeProvider();
    const session = await startWebCall(c.token, { language: 'en' }, provider);
    await webCallTool(c.token, session.callId, 'request_callback', { preferred_time: 'tomorrow' });
    await age(session.callId, 3600);
    const ended = await endWebCall(c.token, session.callId, { bogus: -5 });
    expect(ended.durationSeconds).toBe(600);
    const row = await callRow(session.callId);
    expect(row.outcome).toBe('callback_requested');
    // Anything but whole positive numbers is dropped, not stored.
    expect(row.provider_usage).toBeNull();
  });

  it("refuses another ticket's call, a language not offered, and a call that never got a session", async () => {
    const a = await company();
    const b = await company();
    const { provider } = fakeProvider();
    const session = await startWebCall(a.token, { language: 'en' }, provider);
    await expect(webCallTool(b.token, session.callId, 'get_ticket_status', {})).rejects.toMatchObject({
      code: 'QZ_NOT_FOUND',
    });
    await expect(endWebCall(b.token, session.callId, null)).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
    await expect(startWebCall(a.token, { language: 'ar' }, provider)).rejects.toMatchObject({
      code: 'QZ_LANGUAGE',
    });

    const broken: VoiceProvider = { ...provider, createWebSession: async () => null };
    await expect(startWebCall(a.token, { language: 'en' }, broken)).rejects.toMatchObject({
      code: 'QZ_ASSISTANT_UNAVAILABLE',
    });
    const [failed] = await rawSql<{ duration_seconds: number; ended_at: Date | null }>(
      sql`select duration_seconds, ended_at from call_sessions
          where business_id = ${a.businessId} and id <> ${session.callId}`,
    );
    expect(failed!.ended_at).not.toBeNull();
    expect(failed!.duration_seconds).toBeLessThanOrEqual(1);
  });

  it('ends abandoned calls at the cap', async () => {
    const c = await company();
    const { provider } = fakeProvider();
    const session = await startWebCall(c.token, { language: 'en' }, provider);
    await age(session.callId, 700);
    expect(await closeAbandonedWebCalls(c.businessId)).toBe(1);
    expect(await callRow(session.callId)).toMatchObject({ duration_seconds: 600 });
  });

  it('ends a call through the route a closing page beacons to', async () => {
    const c = await company();
    const { provider } = fakeProvider();
    const session = await startWebCall(c.token, { language: 'en' }, provider);
    const request = new Request('http://localhost/t/x/call/end', {
      method: 'POST',
      body: JSON.stringify({ callId: session.callId, usage: { totalTokenCount: 10 } }),
    });
    const response = await endRoute(request, { params: Promise.resolve({ token: c.token }) });
    expect(response.status).toBe(200);
    expect((await callRow(session.callId)).ended_at).not.toBeNull();
    const again = await endRoute(
      new Request('http://localhost/x', { method: 'POST', body: JSON.stringify({ callId: session.callId }) }),
      { params: Promise.resolve({ token: c.token }) },
    );
    expect(again.status).toBe(409);
  });

  it('mints a one-use Gemini token with the server-built setup', async () => {
    const c = await company();
    const bodies: Record<string, unknown>[] = [];
    const original = globalThis.fetch;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (!url.startsWith(GEMINI_BASE)) return original(input, init);
      expect(url).toBe(`${GEMINI_BASE}/v1beta/auth_tokens`);
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return Response.json({ name: 'auth_tokens/abc123' });
    });
    const session = await startWebCall(c.token, { language: 'en' });
    expect(session.url).toContain('BidiGenerateContentConstrained?access_token=auth_tokens%2Fabc123');
    expect(session.url).not.toContain('test-key');
    expect(bodies[0]).toMatchObject({ uses: 1, bidiGenerateContentSetup: { model: 'models/gemini-4-live' } });
  });
});
