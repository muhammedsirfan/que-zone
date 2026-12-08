import { notFound } from 'next/navigation';
import { ForbiddenError, NotFoundError } from './errors';

/** For pages: something you may not see looks the same as something that does not exist. */
export async function orNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof NotFoundError || error instanceof ForbiddenError) notFound();
    throw error;
  }
}
