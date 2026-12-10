import { sql } from 'drizzle-orm';
import { withActor, type Tx } from '@/server/db/with-actor';
import { ForbiddenError } from '@/server/lib/errors';
import { getEntitlements } from '@/server/services/billing';
import { assertCan, can, type ActorContext } from '@/server/services/permissions';
import { getBusiness } from '@/server/services/tenancy';
import { fromZonedInput, toZonedInput } from '@/shared/domain/dates';
import { ReportRangeSchema } from '@/shared/schemas/reports';
import { STRINGS } from '@/shared/strings/en';
import {
  average,
  bucketsOf,
  bucketUnit,
  median,
  percent,
  resolveRange,
  type BucketUnit,
  type DayRange,
} from './rules';

export interface Report {
  businessName: string;
  currency: string;
  timezone: string;
  range: DayRange;
  totals: {
    received: number;
    finished: number;
    openNow: number;
    overdueNow: number;
    revenueMinor: number;
    /** Days, one decimal; null when nothing was finished as repaired. */
    turnaroundMedianDays: number | null;
    turnaroundAverageDays: number | null;
    repeatCustomerPercent: number | null;
    customers: number;
  };
  /** Open tickets by step, in workflow order. */
  byStep: { name: string; count: number }[];
  trend: { unit: BucketUnit; points: { start: string; received: number; finished: number }[] };
  workload: { name: string | null; open: number; received: number; finished: number }[];
  /** Null when the plan has no voice. */
  voice: { calls: number; minutes: number; costMinor: number; balanceMinor: number } | null;
  canExport: boolean;
}

const nextDay = (day: string) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const oneDecimal = (value: number | null) => (value === null ? null : Math.round(value * 10) / 10);

async function rows<T>(tx: Tx, query: ReturnType<typeof sql>): Promise<T[]> {
  return [...(await tx.execute(query))] as T[];
}

/** True when this person may download reports and the plan includes it (Q118). */
async function exportAllowed(actor: ActorContext): Promise<boolean> {
  if (!can(actor, 'report.export')) return false;
  return (await getEntitlements(actor.businessId)).features.reportsExport;
}

/** The company report for a range (spec §8 Reports, Q120). Reads through RLS as the person asking. */
export async function getReport(actor: ActorContext, raw: unknown): Promise<Report> {
  assertCan(actor, 'report.read');
  const input = ReportRangeSchema.parse(raw);
  const business = await getBusiness(actor);
  const tz = business.timezone;
  const today = toZonedInput(new Date(), tz).slice(0, 10);
  const range = resolveRange(input, today);
  const start = fromZonedInput(`${range.from}T00:00`, tz).toISOString();
  const end = fromZonedInput(`${nextDay(range.to)}T00:00`, tz).toISOString();
  const unit = bucketUnit(range.days);
  const b = actor.businessId;
  const inRange = (column: string) =>
    sql.raw(`${column} >= '${start}'::timestamptz and ${column} < '${end}'::timestamptz`);
  const bucket = (column: string) =>
    sql`to_char(date_trunc(${unit}, ${sql.raw(column)} at time zone ${tz}), 'YYYY-MM-DD')`;

  const data = await withActor(actor, async (tx) => {
    const [totals] = await rows<{
      received: number;
      finished: number;
      open_now: number;
      overdue_now: number;
    }>(
      tx,
      sql`select
        count(*) filter (where ${inRange('t.created_at')})::int as received,
        count(*) filter (where ${inRange('t.closed_at')})::int as finished,
        count(*) filter (where t.closed_at is null)::int as open_now,
        count(*) filter (where t.closed_at is null and t.expected_date < ${today}::date)::int as overdue_now
      from tickets t where t.business_id = ${b} and t.deleted_at is null`,
    );
    const turnaround = await rows<{ days: number }>(
      tx,
      sql`select extract(epoch from t.closed_at - t.created_at) / 86400 as days
      from tickets t where t.business_id = ${b} and t.deleted_at is null
        and t.resolution = 'repaired' and ${inRange('t.closed_at')}`,
    );
    const [revenue] = await rows<{ total: string | null }>(
      tx,
      sql`select sum(e.amount_minor) as total
      from tickets t
      join lateral (
        select e.id, e.amount_minor from estimates e
        where e.ticket_id = t.id and e.business_id = t.business_id
          and not exists (select 1 from estimates n where n.supersedes_id = e.id)
        order by e.created_at desc limit 1
      ) e on true
      where t.business_id = ${b} and t.deleted_at is null and t.resolution = 'repaired'
        and ${inRange('t.closed_at')}
        and exists (
          select 1 from approvals a
          where a.estimate_id = e.id and a.decision = 'approved'
            and not exists (select 1 from approvals n where n.supersedes_id = a.id))`,
    );
    const byStep = await rows<{ name: string; count: number }>(
      tx,
      sql`select min(s.name) as name, count(*)::int as count
      from tickets t join workflow_stages s on s.id = t.stage_id
      where t.business_id = ${b} and t.deleted_at is null and t.closed_at is null
      group by s.key order by min(s.position)`,
    );
    const received = await rows<{ start: string; n: number }>(
      tx,
      sql`select ${bucket('t.created_at')} as start, count(*)::int as n from tickets t
      where t.business_id = ${b} and t.deleted_at is null and ${inRange('t.created_at')} group by 1`,
    );
    const finished = await rows<{ start: string; n: number }>(
      tx,
      sql`select ${bucket('t.closed_at')} as start, count(*)::int as n from tickets t
      where t.business_id = ${b} and t.deleted_at is null and ${inRange('t.closed_at')} group by 1`,
    );
    const [repeat] = await rows<{ customers: number; returning: number }>(
      tx,
      sql`select count(*)::int as customers,
        count(*) filter (where exists (
          select 1 from tickets p where p.business_id = ${b} and p.customer_id = c.customer_id
            and p.deleted_at is null and p.created_at < ${start}::timestamptz))::int as returning
      from (select distinct t.customer_id from tickets t
            where t.business_id = ${b} and t.deleted_at is null and ${inRange('t.created_at')}) c`,
    );
    const workload = await rows<{ name: string | null; open: number; received: number; finished: number }>(
      tx,
      sql`select m.display_name as name,
        count(*) filter (where t.closed_at is null)::int as open,
        count(*) filter (where ${inRange('t.created_at')})::int as received,
        count(*) filter (where ${inRange('t.closed_at')})::int as finished
      from tickets t
      left join memberships m on m.user_id = t.assigned_technician_id and m.business_id = t.business_id
      where t.business_id = ${b} and t.deleted_at is null
        and (t.closed_at is null or ${inRange('t.created_at')} or ${inRange('t.closed_at')})
      group by m.display_name order by m.display_name nulls last`,
    );
    const [calls] = await rows<{ calls: number; minutes: number; cost: string | null }>(
      tx,
      sql`select count(*)::int as calls,
        coalesce(sum(ceil(coalesce(c.duration_seconds, 0) / 60.0)), 0)::int as minutes,
        sum(c.cost_minor) as cost
      from call_sessions c where c.business_id = ${b} and ${inRange('c.started_at')}`,
    );
    return { totals, turnaround, revenue, byStep, received, finished, repeat, workload, calls };
  });

  const ent = await getEntitlements(actor.businessId);
  const days = data.turnaround.map((r) => Number(r.days));
  const receivedBy = new Map(data.received.map((r) => [r.start, r.n]));
  const finishedBy = new Map(data.finished.map((r) => [r.start, r.n]));
  const totals = data.totals!;
  return {
    businessName: business.name,
    currency: business.currency,
    timezone: tz,
    range,
    totals: {
      received: totals.received,
      finished: totals.finished,
      openNow: totals.open_now,
      overdueNow: totals.overdue_now,
      revenueMinor: Number(data.revenue?.total ?? 0),
      turnaroundMedianDays: oneDecimal(median(days)),
      turnaroundAverageDays: oneDecimal(average(days)),
      repeatCustomerPercent: percent(data.repeat?.returning ?? 0, data.repeat?.customers ?? 0),
      customers: data.repeat?.customers ?? 0,
    },
    byStep: data.byStep,
    trend: {
      unit,
      points: bucketsOf(range, unit).map((key) => ({
        start: key,
        received: receivedBy.get(key) ?? 0,
        finished: finishedBy.get(key) ?? 0,
      })),
    },
    workload: data.workload,
    voice: ent.features.voice
      ? {
          calls: data.calls?.calls ?? 0,
          minutes: data.calls?.minutes ?? 0,
          costMinor: Number(data.calls?.cost ?? 0),
          balanceMinor: ent.balanceMinor,
        }
      : null,
    canExport: await exportAllowed(actor),
  };
}

/** The report for download: `report.export` and a plan with exports (Q118). */
export async function getReportForExport(actor: ActorContext, raw: unknown): Promise<Report> {
  assertCan(actor, 'report.export');
  if (!(await getEntitlements(actor.businessId)).features.reportsExport) {
    throw new ForbiddenError('QZ_PLAN_FEATURE', STRINGS.errors.QZ_PLAN_FEATURE);
  }
  return getReport(actor, raw);
}
