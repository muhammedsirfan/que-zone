import { z } from 'zod';
import { APPROVAL_DECISIONS, TEST_OUTCOMES } from '@/shared/domain/enums';

const none = z.object({}).strict().optional();

/**
 * The guard keys a transition row may reference, with their parameters (PLAN D10, §7.3).
 * Milestone M4 adds the implementations; the registry there must cover every key listed here.
 */
export const GUARD_PARAMS = {
  technician_assigned: none,
  inspection_recorded: none,
  estimate_exists: none,
  approval_is: z.object({ decision: z.enum(APPROVAL_DECISIONS) }).strict(),
  repair_recorded: none,
  latest_test_is: z.object({ outcome: z.enum(TEST_OUTCOMES) }).strict(),
  handover_recorded: none,
  all_items_checked: none,
  ticket_closed: none,
} as const;

export type GuardKey = keyof typeof GUARD_PARAMS;
export interface GuardRef {
  key: string;
  params?: Record<string, unknown>;
}
