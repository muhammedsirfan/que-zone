import { createHmac } from 'node:crypto';
import { getEnv } from '@/server/env';

/**
 * A stand-in for the caller's address: addresses are personal data and are never stored. The host in
 * front of the app must set `x-forwarded-for` or `x-real-ip`, otherwise all callers share one key.
 */
export function ipKey(headers: Headers, secret: string = getEnv().IP_HASH_SECRET): string {
  const ip = headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip') || 'unknown';
  return createHmac('sha256', secret).update(ip).digest('hex').slice(0, 32);
}
