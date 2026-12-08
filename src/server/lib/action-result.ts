import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { STRINGS } from '@/shared/strings/en';
import { AppError } from './errors';
import { logger } from './logger';

export type ActionError = { code: string; message: string; fieldErrors?: Record<string, string[]> };
export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: ActionError };

/** Wraps a service call for server actions and route handlers (PLAN §8.3). */
export async function toActionResult<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    unstable_rethrow(error); // lets redirect() and notFound() through
    if (error instanceof z.ZodError) {
      const fieldErrors = z.flattenError(error).fieldErrors as Record<string, string[]>;
      return {
        ok: false,
        error: { code: 'QZ_VALIDATION', message: STRINGS.errors.QZ_VALIDATION, fieldErrors },
      };
    }
    if (error instanceof AppError) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }
    logger.error('unhandled error', { error });
    return { ok: false, error: { code: 'QZ_INTERNAL', message: STRINGS.errors.QZ_INTERNAL } };
  }
}
