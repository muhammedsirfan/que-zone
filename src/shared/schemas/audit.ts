import { z } from 'zod';
import { emptyAsUndefined } from './common';

/** The audit log screen's address parameters (Q127). `before` is a Postgres timestamp from the last page. */
export const AuditListSchema = z.object({
  before: emptyAsUndefined(z.string().regex(/^\d{4}-\d{2}-\d{2}[ T][\d:.]+([+-]\d{2}(:?\d{2})?|Z)$/)),
  entity: emptyAsUndefined(z.string().regex(/^[a-z_]{1,40}$/)),
});
