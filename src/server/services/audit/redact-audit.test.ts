import { describe, expect, it } from 'vitest';
import { redactForAudit } from './redact-audit';

describe('redactForAudit', () => {
  it('masks phones, hides emails, cleans free text and keeps identifiers', () => {
    const result = redactForAudit({
      phoneE164: '+971501234567',
      email: 'a@b.com',
      problemDescription: 'call +971501234567 when ready',
      itemIdentifier: '356938035643809',
      version: 2,
    });
    expect(JSON.stringify(result)).not.toContain('501234567');
    expect(result.email).toBe('[redacted]');
    expect(result.itemIdentifier).toBe('356938035643809');
    expect(result.version).toBe(2);
  });
});
