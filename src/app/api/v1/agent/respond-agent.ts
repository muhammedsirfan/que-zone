import { toActionResult } from '@/server/lib/action-result';
import { authenticate, type AgentCaller } from '@/server/services/voice';
import { DEFAULT_VOCABULARY, fill } from '@/shared/domain/vocabulary';
import { headers, statusOf } from '../status';

/**
 * The pattern for the agent API (spec §5.2): `Authorization: Bearer qz_…` → key, rate limit, plan and block
 * checks → the voice service. Answers `{ ok, data }` like the rest of /api/v1.
 */
export async function respondAgent(
  request: Request,
  work: (caller: AgentCaller) => Promise<unknown>,
  options: { requireOpen?: boolean } = {},
): Promise<Response> {
  let status = 200;
  const result = await toActionResult(async () => {
    try {
      const caller = await authenticate(request.headers.get('authorization'), options);
      return await work(caller);
    } catch (error) {
      status = statusOf(error);
      throw error;
    }
  });
  const body = result.ok
    ? result
    : { ...result, error: { ...result.error, message: fill(result.error.message, DEFAULT_VOCABULARY) } };
  return Response.json(body, { status, headers });
}

/** A body that is not JSON is treated as empty, so the schema answers with its usual 422. */
export async function jsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return {};
  }
}
