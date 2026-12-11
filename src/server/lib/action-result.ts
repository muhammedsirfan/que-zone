import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { STRINGS } from '@/shared/strings/en';
import { AppError } from './errors';
import { logger } from './logger';

/** One refused value. `path` is the full field path, such as `items.0.problem` or `customFields.serial`. */
export type FieldIssue = { path: string; message: string };
export type ActionError = {
  code: string;
  message: string;
  /** By top-level field name only: `items.0.problem` is under `items`. */
  fieldErrors?: Record<string, string[]>;
  /** Every refused value with its full path, so a form can mark the exact field and say why. */
  issues?: FieldIssue[];
};
export type ActionResult<T> = { ok: true; data: T } | { ok: false; error: ActionError };

/** Wraps a service call for server actions and route handlers (PLAN §8.3). */
export async function toActionResult<T>(fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (error) {
    unstable_rethrow(error); // lets redirect() and notFound() through
    if (error instanceof z.ZodError) {
      const fieldErrors = z.flattenError(error).fieldErrors as Record<string, string[]>;
      const issues = error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
      return {
        ok: false,
        error: { code: 'QZ_VALIDATION', message: STRINGS.errors.QZ_VALIDATION, fieldErrors, issues },
      };
    }
    if (error instanceof AppError) {
      return { ok: false, error: { code: error.code, message: error.message } };
    }
    logger.error('unhandled error', { error });
    return { ok: false, error: { code: 'QZ_INTERNAL', message: STRINGS.errors.QZ_INTERNAL } };
  }
}
