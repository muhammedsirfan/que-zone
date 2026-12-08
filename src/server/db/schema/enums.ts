import { pgEnum } from 'drizzle-orm/pg-core';
// Relative import: drizzle-kit does not resolve the "@/" alias.
import * as values from '../../../shared/domain/enums';

export const permScope = pgEnum('perm_scope', values.PERM_SCOPES);
export const actorType = pgEnum('actor_type', values.ACTOR_TYPES);
export const ticketPriority = pgEnum('ticket_priority', values.TICKET_PRIORITIES);
export const holdReason = pgEnum('hold_reason', values.HOLD_REASONS);
export const ticketResolution = pgEnum('ticket_resolution', values.TICKET_RESOLUTIONS);
export const approvalDecision = pgEnum('approval_decision', values.APPROVAL_DECISIONS);
export const testOutcome = pgEnum('test_outcome', values.TEST_OUTCOMES);
export const transitionKind = pgEnum('transition_kind', values.TRANSITION_KINDS);
export const photoKind = pgEnum('photo_kind', values.PHOTO_KINDS);
export const preferredLanguage = pgEnum('preferred_language', values.PREFERRED_LANGUAGES);
export const customFieldType = pgEnum('custom_field_type', values.CUSTOM_FIELD_TYPES);
export const historyEvent = pgEnum('history_event', values.HISTORY_EVENTS);
