import { tryGetActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import type { ActorContext } from '@/server/services/permissions';
import { hit } from '@/server/services/ratelimit';
import { DEFAULT_VOCABULARY, fill } from '@/shared/domain/vocabulary';
import { STRINGS } from '@/shared/strings/en';
import { headers, statusOf } from './status';

/** A JSON body as an object. Anything else reads as empty, and the service's schema then refuses it. */
export async function readBody(request: Request): Promise<Record<string, unknown>> {
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : {};
}

/** The pattern for session-authenticated API routes: same services, same permissions as the screens. */
export async function respond(work: (actor: ActorContext) => Promise<unknown>): Promise<Response> {
  const actor = await tryGetActorContext();
  if (!actor) {
    const error = { code: 'QZ_UNAUTHENTICATED', message: STRINGS.errors.QZ_UNAUTHENTICATED };
    return Response.json({ ok: false, error }, { status: 401, headers });
  }
  let status = 200;
  const result = await toActionResult(async () => {
    try {
      await hit(`api:${actor.userId}`, { max: 120, windowSec: 60 });
      return await work(actor);
    } catch (error) {
      status = statusOf(error);
      throw error;
    }
  });
  // The API speaks the product's default words; a business's own words are for its screens.
  const body = result.ok
    ? result
    : { ...result, error: { ...result.error, message: fill(result.error.message, DEFAULT_VOCABULARY) } };
  return Response.json(body, { status, headers });
}
