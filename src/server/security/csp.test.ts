import { describe, expect, it } from 'vitest';
import { contentSecurityPolicy } from './csp';

const directive = (policy: string, name: string) =>
  policy.split('; ').find((part) => part.startsWith(`${name} `)) ?? '';

describe('content security policy', () => {
  const policy = contentSecurityPolicy({
    nonce: 'abc123',
    supabaseUrl: 'https://x.supabase.co/',
    dev: false,
  });

  it('runs only scripts that carry the nonce of this request', () => {
    expect(directive(policy, 'script-src')).toBe("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("frame-ancestors 'none'");
  });

  it('lets the browser reach Supabase for photos', () => {
    expect(directive(policy, 'connect-src')).toBe(
      "connect-src 'self' https://x.supabase.co wss://generativelanguage.googleapis.com",
    );
    expect(directive(policy, 'img-src')).toContain('https://x.supabase.co');
  });

  it('allows eval in development only', () => {
    expect(contentSecurityPolicy({ nonce: 'n', supabaseUrl: 'http://127.0.0.1:54321', dev: true })).toContain(
      "'unsafe-eval'",
    );
    expect(policy).not.toContain('unsafe-eval');
  });
});
