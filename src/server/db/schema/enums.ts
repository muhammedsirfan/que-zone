import { pgEnum } from 'drizzle-orm/pg-core';

export const permScope = pgEnum('perm_scope', ['all', 'assigned']);
