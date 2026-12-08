import { describe, expect, it } from 'vitest';
import { maskPhone, redact } from './redact';

describe('redact', () => {
  it('replaces sensitive keys at any depth', () => {
    expect(
      redact({ a: { phoneE164: '+971501234567', email: 'x@y.com', password: 'p', token: 't', ok: 1 } }),
    ).toEqual({
      a: { phoneE164: '[redacted]', email: '[redacted]', password: '[redacted]', token: '[redacted]', ok: 1 },
    });
  });

  it('masks phone numbers and emails inside free text', () => {
    const out = redact('call +971 50 123 4567 or 0501234567, mail john.doe@example.com') as string;
    expect(out).not.toContain('123 4567');
    expect(out).not.toContain('0501234567');
    expect(out).not.toContain('john.doe@');
  });

  it('keeps UUIDs, dates, timestamps and ticket numbers readable', () => {
    const text =
      'ticket QZ-000123 12345678-1234-1234-1234-123456789012 on 2026-12-08 at 2026-12-08T10:00:00.000Z';
    expect(redact(text)).toBe(text);
  });

  it('serialises errors without leaking numbers', () => {
    const out = redact(new Error('duplicate key (phone)=(+971501234567)')) as { message: string };
    expect(out.message).not.toContain('501234567');
  });

  it('handles arrays and circular objects', () => {
    const o: Record<string, unknown> = { list: ['+919876543210'] };
    o.self = o;
    expect(JSON.stringify(redact(o))).not.toContain('9876543210');
  });
});

describe('maskPhone', () => {
  it('keeps only the country prefix and last two digits', () => {
    expect(maskPhone('+971501234567')).toBe('+971*******67');
  });
});
