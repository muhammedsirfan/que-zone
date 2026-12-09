import { z } from 'zod';
import { tryGetActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  ValidationError,
  WorkflowError,
} from '@/server/lib/errors';
import type { ActorContext } from '@/server/services/permissions';
import { hit } from '@/server/services/ratelimit';
import { DEFAULT_VOCABULARY, fill } from '@/shared/domain/vocabulary';
import { STRINGS } from '@/shared/strings/en';

// Answers hold personal data of one user's business: nothing may keep a copy.
const headers = { 'Cache-Control': 'private, no-store' };

/** PLAN §8.3. */
const STATUS = [
  [z.ZodError, 422],
  [ValidationError, 422],
  [ForbiddenError, 403],
  [NotFoundError, 404],
  [ConflictError, 409],
  [WorkflowError, 409],
  [RateLimitError, 429],
] as const;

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
      status = STATUS.find(([type]) => error instanceof type)?.[1] ?? 500;
      throw error;
    }
  });
  // The API speaks the product's default words; a business's own words are for its screens.
  const body = result.ok
    ? result
    : { ...result, error: { ...result.error, message: fill(result.error.message, DEFAULT_VOCABULARY) } };
  return Response.json(body, { status, headers });
}
