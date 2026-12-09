import { describe, expect, it } from 'vitest';
import { ipKey } from './ip-key';

const headers = (values: Record<string, string>) => new Headers(values);

describe('ipKey', () => {
  it('is the same for one address and never contains it', () => {
    const key = ipKey(headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }), 'secret');
    expect(key).toBe(ipKey(headers({ 'x-real-ip': '203.0.113.7' }), 'secret'));
    expect(key).toMatch(/^[a-f0-9]{32}$/);
    expect(key).not.toContain('203.0.113.7');
  });

  it('differs between addresses and works without one', () => {
    expect(ipKey(headers({ 'x-real-ip': '203.0.113.8' }), 'secret')).not.toBe(
      ipKey(headers({ 'x-real-ip': '203.0.113.9' }), 'secret'),
    );
    expect(ipKey(headers({}), 'secret')).toMatch(/^[a-f0-9]{32}$/);
  });
});
