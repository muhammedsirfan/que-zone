import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  isNotNull,
  isNull,
  like,
  lt,
  ne,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import { customers, tickets, workflowStages } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { ForbiddenError } from '@/server/lib/errors';
import { scopeOf, type ActorContext } from '@/server/services/permissions';
import { searchCustomers } from '@/server/services/customers';
import { getBusiness } from '@/server/services/tenancy';
import { listTickets, type TicketSummary } from '@/server/services/tickets';
import { weekStart } from '@/shared/domain/dashboard';
import { fromZonedInput, toZonedInput } from '@/shared/domain/dates';
import { parseSearchTerm } from '@/shared/domain/search-term';
import { QuickSearchSchema, TicketFilterSchema } from '@/shared/schemas/search';

export const PAGE_SIZE = 25;

/** The tickets this person may see at all. RLS enforces the same rule in the database. */
function visible(actor: ActorContext) {
  const scope = scopeOf(actor, 'ticket.read');
  if (!scope || !actor.userId) throw new ForbiddenError();
  return and(
    eq(tickets.businessId, actor.businessId),
    isNull(tickets.deletedAt),
    scope === 'assigned' ? eq(tickets.assignedTechnicianId, actor.userId) : undefined,
  );
}

/** Overdue (PLAN Q17): the expected day is before today in the business time zone, and still open. */
const overdue = (timeZone: string) =>
  and(lt(tickets.expectedDate, toZonedInput(new Date(), timeZone).slice(0, 10)), isNull(tickets.closedAt))!;

const startOfDay = (day: string, timeZone: string) => fromZonedInput(`${day}T00:00`, timeZone);
const dayAfter = (day: string) =>
  new Date(Date.parse(`${day}T00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/** A serial number, plate or IMEI of any live item, ignoring case (M15). EXISTS keeps one row per ticket. */
const identifierIs = (q: string) => sql`exists (
  select 1 from ticket_items i
  where i.ticket_id = ${tickets.id} and i.business_id = ${tickets.businessId} and i.deleted_at is null
    and upper(i.identifier) = upper(${q.trim()}))`;

function matches(q: string, country: string): SQL {
  const { seq, phone, phoneEnd } = parseSearchTerm(q, country);
  const any = [
    seq === undefined ? undefined : eq(tickets.seq, seq),
    phone ? eq(customers.phoneE164, phone) : undefined,
    // Digits only, so there is nothing to escape.
    phoneEnd ? like(customers.phoneE164, `%${phoneEnd}`) : undefined,
    q.trim() ? identifierIs(q) : undefined,
  ];
  return or(...any) ?? sql`false`;
}

/** Newest first, 25 at a time. `nextBefore` is the `before` value of the following page. */
export async function searchTickets(
  actor: ActorContext,
  raw: unknown,
  /** The board shows more at once than a page of the list does. */
  pageSize = PAGE_SIZE,
): Promise<{ tickets: TicketSummary[]; nextBefore: number | null }> {
  const filter = TicketFilterSchema.parse(raw);
  const base = visible(actor);
  const { timezone, defaultCountry } = await getBusiness(actor);

  const rows = await withActor(actor, (tx) =>
    tx
      .select({ id: tickets.id, seq: tickets.seq })
      .from(tickets)
      .innerJoin(workflowStages, eq(workflowStages.id, tickets.stageId))
      .leftJoin(customers, eq(customers.id, tickets.customerId))
      .where(
        and(
          base,
          filter.q ? matches(filter.q, defaultCountry) : undefined,
          filter.stage ? eq(workflowStages.key, filter.stage) : undefined,
          filter.technician ? eq(tickets.assignedTechnicianId, filter.technician) : undefined,
          filter.from ? gte(tickets.createdAt, startOfDay(filter.from, timezone)) : undefined,
          filter.to ? lt(tickets.createdAt, startOfDay(dayAfter(filter.to), timezone)) : undefined,
          filter.hold ? eq(tickets.onHold, true) : undefined,
          filter.parts ? and(eq(tickets.onHold, true), eq(tickets.holdReason, 'waiting_parts')) : undefined,
          filter.open ? isNull(tickets.closedAt) : undefined,
          filter.overdue ? overdue(timezone) : undefined,
          filter.unassigned ? isNull(tickets.assignedTechnicianId) : undefined,
          filter.before ? lt(tickets.seq, filter.before) : undefined,
        ),
      )
      // The number is unique per business and grows with time, so pages never overlap.
      .orderBy(desc(tickets.seq))
      .limit(pageSize + 1),
  );

  const page = rows.slice(0, pageSize);
  const found = await listTickets(actor, { ids: page.map((r) => r.id) });
  const byId = new Map(found.map((t) => [t.id, t]));
  return {
    tickets: page.flatMap((r) => byId.get(r.id) ?? []),
    nextBefore: rows.length > pageSize ? page[page.length - 1]!.seq : null,
  };
}

export interface DashboardCounts {
  /** Open tickets at each step, in step order. */
  stages: { key: string; name: string; count: number }[];
  mine: number;
  onHold: number;
  overdue: number;
  /** Taken in since midnight in the business time zone, open or not. */
  receivedToday: number;
  /** Closed, not cancelled, since Monday; and in the whole week before (M27). */
  doneThisWeek: number;
  doneLastWeek: number;
  /** Open and nobody assigned. */
  unassigned: number;
  /** Open, on hold because parts are on order. */
  waitingParts: number;
}

export async function dashboardCounts(actor: ActorContext): Promise<DashboardCounts> {
  // Not assertCan: without a single ticket, an "assigned" grant would read as refused.
  if (!scopeOf(actor, 'dashboard.view')) throw new ForbiddenError();
  const base = visible(actor);
  const { timezone } = await getBusiness(actor);

  return withActor(actor, async (tx) => {
    const open = and(base, isNull(tickets.closedAt));
    const steps = await tx
      .select({ key: workflowStages.key, name: workflowStages.name })
      .from(workflowStages)
      .where(and(eq(workflowStages.businessId, actor.businessId), eq(workflowStages.closesOnEnter, false)))
      .orderBy(asc(workflowStages.position), asc(workflowStages.name));
    const perStep = await tx
      .select({ key: workflowStages.key, count: count() })
      .from(tickets)
      .innerJoin(workflowStages, eq(workflowStages.id, tickets.stageId))
      .where(open)
      .groupBy(workflowStages.key);
    const total = (condition: SQL) => sql<number>`count(*) filter (where ${condition})`.mapWith(Number);
    const [totals] = await tx
      .select({
        mine: total(eq(tickets.assignedTechnicianId, actor.userId!)),
        onHold: total(eq(tickets.onHold, true)),
        overdue: total(overdue(timezone)),
        unassigned: total(isNull(tickets.assignedTechnicianId)),
        waitingParts: total(and(eq(tickets.onHold, true), eq(tickets.holdReason, 'waiting_parts'))!),
      })
      .from(tickets)
      .where(open);

    const today = toZonedInput(new Date(), timezone).slice(0, 10);
    const monday = weekStart(today);
    const thisWeek = startOfDay(monday, timezone);
    const lastWeek = startOfDay(
      new Date(Date.parse(`${monday}T00:00Z`) - 7 * 86_400_000).toISOString().slice(0, 10),
      timezone,
    );
    const done = and(
      isNotNull(tickets.closedAt),
      or(isNull(tickets.resolution), ne(tickets.resolution, 'cancelled')),
    )!;
    const [recent] = await tx
      .select({
        receivedToday: total(gte(tickets.createdAt, startOfDay(today, timezone))),
        doneThisWeek: total(and(done, gte(tickets.closedAt, thisWeek))!),
        doneLastWeek: total(and(done, gte(tickets.closedAt, lastWeek), lt(tickets.closedAt, thisWeek))!),
      })
      .from(tickets)
      .where(and(base, or(gte(tickets.createdAt, lastWeek), gte(tickets.closedAt, lastWeek))));

    // Each service type has its own rows for the same steps, so they are merged by key.
    const names = new Map<string, string>();
    for (const step of steps) if (!names.has(step.key)) names.set(step.key, step.name);
    return {
      stages: [...names].map(([key, name]) => ({
        key,
        name,
        count: perStep.find((p) => p.key === key)?.count ?? 0,
      })),
      mine: totals?.mine ?? 0,
      onHold: totals?.onHold ?? 0,
      overdue: totals?.overdue ?? 0,
      unassigned: totals?.unassigned ?? 0,
      waitingParts: totals?.waitingParts ?? 0,
      receivedToday: recent?.receivedToday ?? 0,
      doneThisWeek: recent?.doneThisWeek ?? 0,
      doneLastWeek: recent?.doneLastWeek ?? 0,
    };
  });
}

export interface QuickResult {
  tickets: { id: string; ticketNumber: string; customerName: string | null; stageName: string }[];
  customers: { id: string; fullName: string }[];
}

const QUICK_LIMIT = 6;

/**
 * The command bar's search (Q125): tickets by number, phone end or item identifier, and customers by name or
 * phone for people who see all customers. Called through a server action, so the words never reach an address.
 */
export async function quickSearch(actor: ActorContext, raw: unknown): Promise<QuickResult> {
  const q = QuickSearchSchema.parse(raw);
  if (!q) return { tickets: [], customers: [] };
  const [found, people] = await Promise.all([
    scopeOf(actor, 'ticket.read') ? searchTickets(actor, { q }, QUICK_LIMIT) : { tickets: [] },
    scopeOf(actor, 'customer.read') === 'all' ? searchCustomers(actor, { q }) : [],
  ]);
  return {
    tickets: found.tickets.map((t) => ({
      id: t.id,
      ticketNumber: t.ticketNumber,
      customerName: t.customerName,
      stageName: t.stageName,
    })),
    customers: people.slice(0, QUICK_LIMIT).map((c) => ({ id: c.id, fullName: c.fullName })),
  };
}
