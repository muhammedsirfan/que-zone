import { z } from 'zod';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  RateLimitError,
  UnauthenticatedError,
  ValidationError,
  WorkflowError,
} from '@/server/lib/errors';

// Answers hold personal data of one user's business: nothing may keep a copy.
export const headers = { 'Cache-Control': 'private, no-store' };

/** PLAN §8.3: which error gives which HTTP status. */
export const STATUS = [
  [UnauthenticatedError, 401],
  [z.ZodError, 422],
  [ValidationError, 422],
  [ForbiddenError, 403],
  [NotFoundError, 404],
  [ConflictError, 409],
  [WorkflowError, 409],
  [RateLimitError, 429],
] as const;

export function statusOf(error: unknown): number {
  return STATUS.find(([type]) => error instanceof type)?.[1] ?? 500;
}
