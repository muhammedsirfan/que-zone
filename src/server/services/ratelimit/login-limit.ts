import { createHmac } from 'node:crypto';
import { getEnv } from '@/server/env';
import { ipKey } from './ip-key';
import { hit } from './ratelimit.service';

/** Both the address and the email are limited, and neither is stored (PLAN §12). */
export async function hitLogin(headers: Headers, email: string): Promise<void> {
  const env = getEnv();
  const emailKey = createHmac('sha256', env.IP_HASH_SECRET)
    .update(email.trim().toLowerCase())
    .digest('hex')
    .slice(0, 32);
  await hit(`login-ip:${ipKey(headers)}`, { max: env.LOGIN_IP_LIMIT, windowSec: 60 });
  await hit(`login-email:${emailKey}`, { max: env.LOGIN_EMAIL_LIMIT, windowSec: 60 });
}
