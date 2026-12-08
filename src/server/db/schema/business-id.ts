import { uuid } from 'drizzle-orm/pg-core';
import { businesses } from './tenancy';

/** Separate from columns.ts so that tenancy.ts does not import itself in a cycle. */
export const businessId = () =>
  uuid('business_id')
    .notNull()
    .references(() => businesses.id);
