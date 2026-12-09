import { RateLimitError } from '@/server/lib/errors';
import { logger } from '@/server/lib/logger';
import { hit, ipKey } from '@/server/services/ratelimit';

export const dynamic = 'force-dynamic';

/** For an uptime monitor. Counting the call touches the database, so "ok" means both are up. */
export async function GET(request: Request) {
  try {
    await hit(`health:${ipKey(request.headers)}`, { max: 30, windowSec: 60 });
    return Response.json({ ok: true });
  } catch (error) {
    if (error instanceof RateLimitError) return Response.json({ ok: false }, { status: 429 });
    logger.error('health check failed', { error });
    return Response.json({ ok: false }, { status: 503 });
  }
}
