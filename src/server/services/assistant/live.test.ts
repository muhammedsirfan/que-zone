import { describe, expect, it } from 'vitest';
import { liveTokenRequest } from './live';

describe('Gemini Live token request', () => {
  const now = new Date('2026-12-10T10:00:00.000Z');
  const body = liveTokenRequest({
    model: 'gemini-4-live',
    language: 'ar',
    systemInstruction: 'PROMPT',
    tools: [{ name: 'get_ticket_status' }],
    maxSeconds: 600,
    now,
  });

  it('is good for one session, opened within a minute, living a minute past the call cap', () => {
    expect(body.uses).toBe(1);
    expect(body.newSessionExpireTime).toBe('2026-12-10T10:01:00.000Z');
    expect(body.expireTime).toBe('2026-12-10T10:11:00.000Z');
  });

  it('fixes the whole setup on the server: model, prompt, tools, audio out', () => {
    expect(body).not.toHaveProperty('fieldMask');
    expect(body.bidiGenerateContentSetup).toMatchObject({
      model: 'models/gemini-4-live',
      generationConfig: { responseModalities: ['AUDIO'] },
      systemInstruction: { parts: [{ text: 'PROMPT' }] },
      tools: [{ functionDeclarations: [{ name: 'get_ticket_status' }] }],
      inputAudioTranscription: { languageCodes: ['ar-XA'] },
    });
  });
});
