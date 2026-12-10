import { z } from 'zod';
import { emptyAsUndefined } from './common';

/** A ticked checkbox arrives as "on", a link as "1". */
const flag = z.preprocess(
  (value) => (value === true || value === 'on' || value === '1' ? true : undefined),
  z.boolean().optional(),
);

const day = emptyAsUndefined(z.iso.date());

const filters = z.object({
  q: emptyAsUndefined(z.string().trim().max(40)),
  stage: emptyAsUndefined(z.string().max(60)),
  technician: emptyAsUndefined(z.uuid()),
  from: day,
  to: day,
  hold: flag,
  /** Only tickets on hold because they wait for parts (M17). */
  parts: flag,
  overdue: flag,
  /** Nobody is assigned yet (M27). */
  unassigned: flag,
  open: flag,
  /** How the page shows the result; the search itself ignores it. */
  view: emptyAsUndefined(z.enum(['board'])),
  /** Paging: show tickets numbered below this one. */
  before: emptyAsUndefined(z.coerce.number().int().positive()),
});

/** Accepts address parameters, where a repeated name arrives as a list. Unset filters are left out. */
export const TicketFilterSchema = z
  .preprocess(
    (input) =>
      Object.fromEntries(
        Object.entries((input ?? {}) as Record<string, unknown>).map(([key, value]) => [
          key,
          Array.isArray(value) ? value[0] : value,
        ]),
      ),
    filters,
  )
  .transform(
    (value) =>
      Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as z.output<
        typeof filters
      >,
  );

export type TicketFilter = z.output<typeof filters>;

/** The command bar's words (Q125). Empty means "show the pages only". */
export const QuickSearchSchema = z.string().trim().max(40);
