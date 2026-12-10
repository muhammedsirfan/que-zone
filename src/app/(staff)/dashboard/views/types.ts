import type { DashboardCounts } from '@/server/services/search';
import type { ActorContext } from '@/server/services/permissions';
import type { Stage } from '@/server/services/workflow';

/** What every home-page view is given; each reads the rest itself. */
export interface ViewProps {
  actor: ActorContext;
  counts: DashboardCounts;
  stages: Stage[];
  timezone: string;
  /** "YYYY-MM-DD" in the business time zone. */
  today: string;
}

/** A list link that shows exactly the open tickets a number counted. */
export const openList = (query: string) => `/tickets?${query}&open=1`;

export const stepCount = (counts: DashboardCounts, key: string) =>
  counts.stages.find((stage) => stage.key === key)?.count ?? 0;
