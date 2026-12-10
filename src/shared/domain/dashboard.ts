import { can, scopeOf, type PermissionSubject } from '@/shared/permissions/can';
import { isOverdue } from './dates';

/** Which parts of the home page a person sees (spec §5.3). Read from permissions only, never role names. */
export interface DashboardViews {
  /** Takes tickets in and hands them back: reception. */
  frontDesk: boolean;
  /** Works only on tickets assigned to them: technicians. */
  myJobs: boolean;
  /** Runs the whole shop: managers and admins. */
  shopFloor: boolean;
  /** Plan, staff limit, voice balance and setup: admins. */
  health: boolean;
}

export function dashboardViews(subject: PermissionSubject): DashboardViews {
  const reports = can(subject, 'report.read');
  return {
    frontDesk: can(subject, 'ticket.create') && !reports,
    myJobs: scopeOf(subject, 'ticket.read') === 'assigned',
    shopFloor: reports,
    health: can(subject, 'billing.read') || can(subject, 'business.settings.manage'),
  };
}

export type Trend = { direction: 'up' | 'down' | 'flat'; change: number };

/** This period against the one before. */
export function trend(current: number, previous: number): Trend {
  const change = current - previous;
  return { direction: change > 0 ? 'up' : change < 0 ? 'down' : 'flat', change };
}

export type Greeting = 'morning' | 'afternoon' | 'evening';

/** The hour is the business's local hour. */
export function greeting(hour: number): Greeting {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  return 'evening';
}

const DAY = 86_400_000;
const utc = (day: string) => Date.parse(`${day}T00:00:00Z`);

/** The Monday of the week that holds `day` (both "YYYY-MM-DD"). */
export function weekStart(day: string): string {
  const at = utc(day);
  const sinceMonday = (new Date(at).getUTCDay() + 6) % 7;
  return new Date(at - sinceMonday * DAY).toISOString().slice(0, 10);
}

/** The calendar day `days` before `day` (both "YYYY-MM-DD"). */
export function daysBefore(day: string, days: number): string {
  return new Date(utc(day) - days * DAY).toISOString().slice(0, 10);
}

/** Whole days from one calendar day to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / DAY);
}

/** What a technician should pick up next: overdue first, then the soonest due, then the oldest. */
export function doNextOrder<
  T extends { expectedDate: string | null; closedAt: Date | null; createdAt: Date },
>(tickets: T[], today: string): T[] {
  const late = (t: T) => (isOverdue(t.expectedDate, !!t.closedAt, today) ? 0 : 1);
  return [...tickets].sort(
    (a, b) =>
      late(a) - late(b) ||
      (a.expectedDate ?? '9999').localeCompare(b.expectedDate ?? '9999') ||
      a.createdAt.getTime() - b.createdAt.getTime(),
  );
}
