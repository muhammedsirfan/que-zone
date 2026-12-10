import { describe, expect, it } from 'vitest';
import { DEFAULT_VOCABULARY } from '@/shared/domain/vocabulary';
import { renderEmail, TEMPLATE_KEYS, type TemplateInput } from './templates';

const base: TemplateInput = {
  key: 'ticket_created',
  vocabulary: DEFAULT_VOCABULARY,
  business: {
    name: 'Gulf Laptop Care',
    logoUrl: 'https://example.com/logo.png',
    color: '#1d4ed8',
    phone: '+971 4 000 0000',
    email: 'help@example.com',
    address: null,
    website: null,
  },
  customerName: 'Mona',
  ticketNumber: 'QZ-000123',
  stageLabel: 'Being repaired',
  trackingUrl: 'https://app.example.com/t/abc',
};

describe('email templates', () => {
  it('every template names the ticket or the link, and has no unfilled word', () => {
    for (const key of TEMPLATE_KEYS) {
      const email = renderEmail({ ...base, key });
      const all = `${email.subject}\n${email.text}\n${email.html}`;
      expect(all, key).toContain('https://app.example.com/t/abc');
      expect(email.subject, key).toMatch(/QZ-000123|Ticket|ticket|estimate|ready/i);
      expect(all, key).not.toMatch(/\{\w+\}/);
    }
  });

  it('escapes what a customer or business typed', () => {
    const email = renderEmail({
      ...base,
      customerName: '<script>alert(1)</script>',
      business: { ...base.business, name: 'A & B "Repairs"' },
    });
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;');
    expect(email.html).toContain('A &amp; B &quot;Repairs&quot;');
  });

  it('leaves the link out when it is switched off, and refuses a non-web address', () => {
    expect(renderEmail({ ...base, trackingUrl: null }).html).not.toContain('<a href');
    expect(renderEmail({ ...base, trackingUrl: 'javascript:alert(1)' }).html).not.toContain('javascript');
  });

  it('offers the assistant call and chat only with a working customer link (M32)', () => {
    const assistant = {
      callUrl: 'https://app.example.com/t/abc/call',
      chatUrl: 'https://app.example.com/t/abc/chat',
    };
    const email = renderEmail({ ...base, assistant });
    expect(email.text).toContain('https://app.example.com/t/abc/call');
    expect(email.html).toContain('https://app.example.com/t/abc/chat');
    expect(renderEmail({ ...base, assistant: null }).text).not.toContain('/call');
    expect(renderEmail({ ...base, trackingUrl: null, assistant }).text).not.toContain('/call');
    expect(
      renderEmail({ ...base, assistant: { callUrl: 'javascript:alert(1)', chatUrl: 'javascript:x' } }).html,
    ).not.toContain('javascript');
  });

  it('a chat-only plan (Standard) gets the chat link without the call link (M34)', () => {
    const email = renderEmail({
      ...base,
      assistant: { callUrl: null, chatUrl: 'https://app.example.com/t/abc/chat' },
    });
    expect(email.text).toContain('https://app.example.com/t/abc/chat');
    expect(email.html).toContain('https://app.example.com/t/abc/chat');
    expect(email.text).not.toContain('/call');
  });

  it('uses the business words', () => {
    const email = renderEmail({
      ...base,
      vocabulary: { ...DEFAULT_VOCABULARY, item: { one: 'vehicle', many: 'vehicles' } },
    });
    expect(email.text).toContain('your vehicle');
  });

  it('shows the step name on a stage change', () => {
    expect(renderEmail({ ...base, key: 'stage_changed' }).text).toContain('Being repaired');
  });
});
