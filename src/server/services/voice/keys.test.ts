import { describe, expect, it } from 'vitest';
import { hashApiKey, KEY_PATTERN, last4, newApiKey } from './keys';

describe('agent API keys', () => {
  it('makes a key in the documented shape and keeps only its hash', () => {
    const { key, prefix, hash } = newApiKey();
    expect(key).toMatch(KEY_PATTERN);
    expect(key.startsWith(prefix)).toBe(true);
    expect(hash).toBe(hashApiKey(key));
    expect(hash).not.toContain(key);
    expect(newApiKey().key).not.toBe(key);
  });
});

describe('caller last four digits', () => {
  it('keeps the last four digits only', () => {
    expect(last4('+971 50 765 4321')).toBe('4321');
    expect(last4('12')).toBeNull();
    expect(last4(undefined)).toBeNull();
  });
});
