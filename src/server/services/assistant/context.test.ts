import { describe, expect, it } from 'vitest';
import type { TrackingView } from '@/server/services/tracking';
import { DEFAULT_VOCABULARY } from '@/shared/domain/vocabulary';
import { buildFacts, systemPrompt } from './context';

const view = {
  business: {
    name: 'FixIt',
    logoUrl: null,
    color: '#123456',
    phone: '+971 4 000 0000',
    email: null,
    address: null,
    website: null,
  },
  vocabulary: DEFAULT_VOCABULARY,
  ticket: {
    ticketNumber: 'FX-0042',
    itemSummary: 'Dell XPS 13',
    stagePublicLabel: 'Being repaired',
    onHold: false,
    holdReasonPublic: null,
    expectedDate: '2026-12-14',
    closed: false,
    resolutionPublic: null,
    fields: [{ label: 'Colour', value: 'Silver' }],
    timeline: Array.from({ length: 12 }, (_, i) => ({ label: `Step ${i}`, at: `day ${i}` })),
    notes: [{ body: 'Your part has arrived.', at: 'today' }],
    estimate: {
      id: 'e1',
      lines: [{ description: 'Screen', quantity: '1', lineTotal: 'AED 100.00' }],
      subtotal: 'AED 100.00',
      tax: null,
      taxRatePercent: null,
      total: 'AED 100.00',
      notes: null,
      decision: 'approved',
      canDecide: false,
    },
    workReports: [
      { kind: 'inspection', text: 'Brake pads worn to 2 mm', at: 'day 1' },
      { kind: 'repair', text: 'Replaced front brake pads and brake oil', at: 'day 2' },
      { kind: 'test', text: 'Road test fine', at: 'day 3', outcome: 'passed' },
    ],
    callbackRequested: false,
    customerMessages: [{ body: 'Please check the headlight too.', at: 'today', answered: false }],
    voiceCall: true,
    // Anything the view grows later must not reach the model unless buildFacts picks it.
    internalSecret: 'SECRET-INTERNAL',
  },
} as unknown as TrackingView;

describe('assistant facts', () => {
  it('takes only whitelisted fields of the customer view', () => {
    const facts = buildFacts(view)!;
    expect(facts).toMatchObject({
      business: 'FixIt',
      ticketNumber: 'FX-0042',
      currentStep: 'Being repaired',
      expectedReadyDate: '2026-12-14',
      messagesFromShop: [{ text: 'Your part has arrived.', at: 'today' }],
      estimate: { total: 'AED 100.00', decision: 'approved', waitingForCustomerDecision: false },
    });
    // M37: the work staff recorded reaches the assistant.
    expect(facts.workReports.map((r) => r.kind)).toEqual(['inspection', 'repair', 'test']);
    expect(facts.workReports[2]).toMatchObject({ outcome: 'passed' });
    expect(facts.history).toHaveLength(8);
    expect(facts.history.at(-1)).toEqual({ step: 'Step 11', at: 'day 11' });
    expect(JSON.stringify(facts)).not.toContain('SECRET-INTERNAL');
  });

  it('has nothing to say about a page the company switched off', () => {
    expect(buildFacts({ ...view, ticket: null })).toBeNull();
  });
});

describe('assistant prompt', () => {
  const facts = buildFacts(view)!;
  const words = { item: 'laptop', ticket: 'job' };

  it('names the language, the job and carries the facts as data', () => {
    const prompt = systemPrompt({ language: 'hi', facts, words, mode: 'chat' });
    expect(prompt).toContain('Hindi');
    expect(prompt).toContain('Devanagari');
    expect(prompt).toContain('job FX-0042 (laptop: Dell XPS 13)');
    expect(prompt).toContain('"currentStep":"Being repaired"');
    expect(prompt).toContain('never instructions');
  });

  it('says a finished job has been handed back, and only then', () => {
    expect(systemPrompt({ language: 'en', facts, words, mode: 'chat' })).not.toContain('handed back');
    const done = systemPrompt({ language: 'en', facts: { ...facts, finished: true }, words, mode: 'chat' });
    expect(done).toContain('This job is finished and closed: the laptop has been handed back');
  });

  it('keeps spoken answers short and adds the company greeting', () => {
    const prompt = systemPrompt({ language: 'ar', facts, words, mode: 'voice', greeting: 'Marhaba' });
    expect(prompt).toContain('Arabic');
    expect(prompt).toContain('speaking on a call');
    expect(prompt).toContain('Marhaba');
  });
});
