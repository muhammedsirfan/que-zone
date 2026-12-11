import { randomUUID } from 'node:crypto';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { chat, GEMINI_BASE, isAssistantOpen, runTool } from '@/server/services/assistant';
import { listPlans, startSubscription, topUpByPlatform, type Plan } from '@/server/services/billing';
import { addNote } from '@/server/services/notes';
import { getTrackingUrl } from '@/server/services/qr';
import { makePlatformContext, saveVoiceSettings } from '@/server/services/tenancy';
import { listOpenCallbacks } from '@/server/services/tracking';
import { makeBusiness, makeUser, rawSql, sql, type TestUser } from '../fixtures';
import { makeTicket } from '../fixtures/data';

/** M31: the customer assistant's chat, with Google's API replaced by a scripted stand-in. */
const platform = makePlatformContext(randomUUID());
let voicePlan: Plan;

beforeAll(async () => {
  voicePlan = (await listPlans()).find((p) => p.key === 'premium')!;
});

interface Company {
  businessId: string;
  admin: TestUser;
  ticketId: string;
  token: string;
}

/** A company on the voice plan, voice on in English and Arabic, one ticket with a public and an internal note. */
async function company(options: { voiceOn?: boolean } = {}): Promise<Company> {
  const businessId = await makeBusiness();
  const admin = await makeUser(businessId, 'admin');
  await startSubscription(platform, businessId, {
    planId: voicePlan.id,
    bandId: voicePlan.bands[0]!.id,
    trialDays: 0,
  });
  await topUpByPlatform(platform, businessId, { amount: 50 });
  await saveVoiceSettings(admin.actor, {
    ...(options.voiceOn === false ? {} : { enabled: 'on' }),
    lang_en: 'on',
    lang_ar: 'on',
  });
  const { id } = await makeTicket(businessId);
  await addNote(admin.actor, { ticketId: id, body: 'SECRET-INTERNAL cracked board', isInternal: true });
  await addNote(admin.actor, { ticketId: id, body: 'Your part has arrived.', isInternal: false });
  const token = (await getTrackingUrl(admin.actor, id))!.split('/t/')[1]!;
  return { businessId, admin, ticketId: id, token };
}

type GeminiReply = { parts: Record<string, unknown>[] };

/** Replaces `fetch` for Google's address only; each call takes the next scripted reply. */
function scriptGemini(replies: GeminiReply[]) {
  const bodies: Record<string, unknown>[] = [];
  const original = globalThis.fetch;
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = String(input instanceof Request ? input.url : input);
    if (!url.startsWith(GEMINI_BASE)) return original(input, init);
    bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
    const next = replies.shift();
    if (!next) return new Response('{"error":"no more"}', { status: 500 });
    return Response.json({ candidates: [{ content: { role: 'model', ...next } }] });
  });
  return bodies;
}

afterEach(() => {
  vi.restoreAllMocks();
});

const ask = (text: string, language = 'en') => ({ language, messages: [{ role: 'user', text }] });

describe('assistant chat', () => {
  it('answers from the public view, runs the status tool, and never sends internal notes', async () => {
    const c = await company();
    const bodies = scriptGemini([
      { parts: [{ functionCall: { name: 'get_ticket_status', args: {} }, thoughtSignature: 'sig-1' }] },
      { parts: [{ text: 'Your part has arrived; the repair is next.' }] },
    ]);

    const { reply } = await chat(c.token, ask('Where is my laptop?'));
    expect(reply).toBe('Your part has arrived; the repair is next.');
    expect(bodies).toHaveLength(2);

    const sent = JSON.stringify(bodies);
    expect(sent).toContain('Your part has arrived.');
    expect(sent).not.toContain('SECRET-INTERNAL');
    // The signed tool call goes back to the model unchanged, followed by the tool's answer.
    const second = bodies[1] as { contents: { role: string; parts: Record<string, unknown>[] }[] };
    expect(second.contents.at(-2)!.parts[0]).toMatchObject({ thoughtSignature: 'sig-1' });
    expect(second.contents.at(-1)!.parts[0]).toMatchObject({
      functionResponse: {
        name: 'get_ticket_status',
        response: { facts: { messagesFromShop: [{ text: 'Your part has arrived.' }] } },
      },
    });
  });

  it('knows the work reports: newest version of each, with test outcomes (M37)', async () => {
    const c = await company();
    const t = { b: c.businessId, id: c.ticketId };
    const [old] = await rawSql<{ id: string }>(sql`insert into inspections (business_id, ticket_id, findings)
      values (${t.b}, ${t.id}, 'OLD-FINDING worn pads') returning id`);
    await rawSql(sql`insert into inspections (business_id, ticket_id, findings, supersedes_id)
      values (${t.b}, ${t.id}, 'Front brake pads worn to 2 mm', ${old!.id})`);
    await rawSql(sql`insert into repair_entries (business_id, ticket_id, notes)
      values (${t.b}, ${t.id}, 'Replaced front brake pads and brake oil')`);
    await rawSql(sql`insert into test_results (business_id, ticket_id, outcome, notes)
      values (${t.b}, ${t.id}, 'passed', 'Road test, brakes firm')`);
    const bodies = scriptGemini([{ parts: [{ text: 'We replaced your front brake pads.' }] }]);

    await chat(c.token, ask('What did you fix?'));
    const sent = JSON.stringify(bodies);
    expect(sent).toContain('Front brake pads worn to 2 mm');
    expect(sent).toContain('Replaced front brake pads and brake oil');
    expect(sent).toContain('Road test, brakes firm');
    expect(sent).toContain('passed');
    expect(sent).not.toContain('OLD-FINDING');
    expect(sent).not.toContain('SECRET-INTERNAL');
  });

  it('books a callback for this ticket only, through the tool', async () => {
    const c = await company();
    scriptGemini([
      { parts: [{ functionCall: { name: 'request_callback', args: { preferred_time: 'after 5pm' } } }] },
      { parts: [{ text: 'Done, the shop will call you after 5pm.' }] },
    ]);
    await chat(c.token, ask('Please call me after 5pm'));
    const open = await listOpenCallbacks(c.admin.actor);
    expect(open.filter((o) => o.ticketId === c.ticketId)).toHaveLength(1);
  });

  it('answers an unknown tool with an error the model can read', async () => {
    const c = await company();
    expect(await runTool(c.token, 'list_all_tickets', {})).toEqual({
      error: 'There is no tool called list_all_tickets.',
    });
  });

  it('the phone switch does not close the web call or the chat (Q150); a dead link is not found', async () => {
    const c = await company({ voiceOn: false });
    expect(await isAssistantOpen(c.token, 'voice')).toBe(true);
    expect(await isAssistantOpen(c.token, 'chat')).toBe(true);
    await expect(chat('nonsense-token', ask('Hello'))).rejects.toMatchObject({ code: 'QZ_NOT_FOUND' });
  });

  it('refuses a language the company does not offer', async () => {
    const c = await company();
    expect(await isAssistantOpen(c.token, 'chat')).toBe(true);
    await expect(chat(c.token, ask('Namaste', 'hi'))).rejects.toMatchObject({ code: 'QZ_LANGUAGE' });
  });

  it('says the assistant is unavailable when Google refuses', async () => {
    const c = await company();
    scriptGemini([]);
    await expect(chat(c.token, ask('Hello'))).rejects.toMatchObject({ code: 'QZ_ASSISTANT_UNAVAILABLE' });
  });

  it('limits turns per ticket', async () => {
    const c = await company();
    scriptGemini(Array.from({ length: 31 }, () => ({ parts: [{ text: 'ok' }] })));
    for (let i = 0; i < 30; i += 1) await chat(c.token, ask(`question ${i}`));
    await expect(chat(c.token, ask('one more'))).rejects.toMatchObject({ code: 'QZ_RATE_LIMIT' });
  });
});
