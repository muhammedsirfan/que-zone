import { z } from 'zod';
import { emptyAsUndefined } from './common';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** The report range from the address (`?from=…&to=…`). Missing dates mean the last 30 days (Q119). */
export const ReportRangeSchema = z.object({
  from: emptyAsUndefined(day),
  to: emptyAsUndefined(day),
});
