import { z } from 'zod';
import { emptyAsUndefined } from './common';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * The report range from the address (`?from=…&to=…`). Missing dates mean the last 30 days (Q119). Anyone can
 * type into the address, so a date that is not a date is dropped (like a missing one), never an error page.
 */
export const ReportRangeSchema = z.object({
  from: emptyAsUndefined(day).catch(undefined),
  to: emptyAsUndefined(day).catch(undefined),
});
