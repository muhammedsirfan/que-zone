import { and, asc, desc, eq, isNull, sql } from 'drizzle-orm';
import {
  auditLog,
  businesses,
  businessTypes,
  memberships,
  subscriptionEvents,
  tickets,
} from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { NotFoundError } from '@/server/lib/errors';
import {
  getBillingState,
  listInvoices,
  listLedger,
  type Invoice,
  type LedgerRow,
  type SubscriptionInfo,
  type WarningKey,
} from '@/server/services/billing';
import type { PlatformContext } from '@/server/services/tenancy';
import { companyGrowth, lastMonths, mrrHistory } from './growth';

/**
 * What the platform owner sees about companies: counts, sums and dates only (spec §8 Super Admin, privacy
 * rule). Nothing here selects a customer, ticket text, item or note column; the privacy test checks it.
 */
export interface CompanyRow {
  id: string;
  name: string;
  slug: string;
  businessType: string | null;
  createdAt: Date;
  staffCount: number;
  ticketsThisMonth: number;
  openTickets: number;
  lastTicketAt: Date | null;
  lastActivityAt: Date | null;
  subscription: SubscriptionInfo | null;
  status: string;
  staffLimit: number | null;
  balanceMinor: number;
  warnings: WarningKey[];
  /** The plan includes the AI voice agent. */
  voiceFeature: boolean;
}

export interface PlatformOverview {
  mrrMinor: number;
  currency: string;
  companies: CompanyRow[];
  counts: {
    total: number;
    active: number;
    trialing: number;
    /** Trials that end within the next 7 days. */
    trialsEnding: number;
    pastDue: number;
    suspended: number;
  };
}

const monthStart = () => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
};

async function companyRows(businessId?: string): Promise<CompanyRow[]> {
  const base = await withSystem(async (tx) => {
    const list = await tx
      .select({
        id: businesses.id,
        name: businesses.name,
        slug: businesses.slug,
        businessType: businessTypes.name,
        createdAt: businesses.createdAt,
      })
      .from(businesses)
      .leftJoin(businessTypes, eq(businessTypes.id, businesses.businessTypeId))
      .where(and(isNull(businesses.deletedAt), businessId ? eq(businesses.id, businessId) : undefined))
      .orderBy(desc(businesses.createdAt));
    const since = monthStart().toISOString();
    const ticketCounts = await tx
      .select({
        businessId: tickets.businessId,
        thisMonth: sql<number>`count(*) filter (where ${tickets.createdAt} >= ${since}::timestamptz)::int`,
        open: sql<number>`count(*) filter (where ${tickets.closedAt} is null)::int`,
        last: sql<Date | null>`max(${tickets.createdAt})`,
      })
      .from(tickets)
      .where(businessId ? eq(tickets.businessId, businessId) : undefined)
      .groupBy(tickets.businessId);
    const staff = await tx
      .select({ businessId: memberships.businessId, n: sql<number>`count(*)::int` })
      .from(memberships)
      .where(
        and(eq(memberships.isActive, true), businessId ? eq(memberships.businessId, businessId) : undefined),
      )
      .groupBy(memberships.businessId);
    const activity = await tx
      .select({ businessId: auditLog.businessId, last: sql<Date | null>`max(${auditLog.occurredAt})` })
      .from(auditLog)
      .where(businessId ? eq(auditLog.businessId, businessId) : undefined)
      .groupBy(auditLog.businessId);
    return { list, ticketCounts, staff, activity };
  });
  const byId = <T extends { businessId: string }>(rows: T[]) => new Map(rows.map((r) => [r.businessId, r]));
  const counts = byId(base.ticketCounts);
  const staff = byId(base.staff);
  const activity = byId(base.activity);
  const asDate = (value: Date | string | null | undefined) => (value ? new Date(value) : null);

  return Promise.all(
    base.list.map(async (company) => {
      const lastTicketAt = asDate(counts.get(company.id)?.last);
      // A new company with no tickets yet counts its quiet days from when it was created.
      const state = await getBillingState(company.id, { lastTicketAt: lastTicketAt ?? company.createdAt });
      return {
        ...company,
        staffCount: staff.get(company.id)?.n ?? 0,
        ticketsThisMonth: counts.get(company.id)?.thisMonth ?? 0,
        openTickets: counts.get(company.id)?.open ?? 0,
        lastTicketAt,
        lastActivityAt: asDate(activity.get(company.id)?.last),
        subscription: state.subscription,
        status: state.entitlements.managed ? state.entitlements.status : 'none',
        staffLimit: state.entitlements.staffLimit,
        balanceMinor: state.entitlements.balanceMinor,
        warnings: state.entitlements.warnings,
        voiceFeature: state.entitlements.features.voice,
      };
    }),
  );
}

/** The platform home: MRR, counts and every company with its warnings (Q103). */
export async function getOverview(_platform: PlatformContext): Promise<PlatformOverview> {
  const companies = await companyRows();
  const paying = companies.filter((c) => c.status === 'active' || c.status === 'past_due');
  return {
    mrrMinor: paying.reduce((sum, c) => sum + (c.subscription?.monthlyPriceMinor ?? 0), 0),
    currency: companies.find((c) => c.subscription)?.subscription?.currency ?? 'AED',
    companies,
    counts: {
      total: companies.length,
      active: companies.filter((c) => c.status === 'active').length,
      trialing: companies.filter((c) => c.status === 'trialing').length,
      trialsEnding: companies.filter(
        (c) =>
          c.status === 'trialing' &&
          !!c.subscription?.trialEndsAt &&
          c.subscription.trialEndsAt.getTime() - Date.now() < 7 * 86_400_000,
      ).length,
      pastDue: companies.filter((c) => c.status === 'past_due').length,
      suspended: companies.filter((c) => c.status === 'suspended').length,
    },
  };
}

export interface CompanyDetail extends CompanyRow {
  invoices: Invoice[];
  ledger: LedgerRow[];
  unbilledUsageMinor: number;
  /** Tickets created per month, oldest first, last six months. */
  ticketsByMonth: { month: string; count: number }[];
  events: { type: string; monthlyPriceMinor: number; occurredAt: Date }[];
}

export async function getCompany(_platform: PlatformContext, businessId: string): Promise<CompanyDetail> {
  const [row] = await companyRows(businessId);
  if (!row) throw new NotFoundError();
  const [state, invoiceList, ledger, extra] = await Promise.all([
    getBillingState(businessId),
    listInvoices(businessId),
    listLedger(businessId, 50),
    withSystem(async (tx) => {
      const months = await tx
        .select({
          month: sql<string>`to_char(date_trunc('month', ${tickets.createdAt}), 'YYYY-MM')`,
          count: sql<number>`count(*)::int`,
        })
        .from(tickets)
        .where(
          and(
            eq(tickets.businessId, businessId),
            sql`${tickets.createdAt} >= date_trunc('month', now()) - interval '5 months'`,
          ),
        )
        .groupBy(sql`1`)
        .orderBy(asc(sql`1`));
      const events = await tx
        .select({
          type: subscriptionEvents.type,
          monthlyPriceMinor: subscriptionEvents.monthlyPriceMinor,
          occurredAt: subscriptionEvents.occurredAt,
        })
        .from(subscriptionEvents)
        .where(eq(subscriptionEvents.businessId, businessId))
        .orderBy(desc(subscriptionEvents.occurredAt));
      return { months, events };
    }),
  ]);
  return {
    ...row,
    invoices: invoiceList,
    ledger,
    unbilledUsageMinor: state.unbilledUsageMinor,
    ticketsByMonth: extra.months,
    events: extra.events,
  };
}

export interface PlatformGrowth {
  currency: string;
  mrr: { month: string; mrrMinor: number }[];
  companies: { month: string; added: number; total: number }[];
}

/** The last 12 months of MRR and companies for the platform overview (M22, Q123). Sums only. */
/** Pass the overview when the page has it already, to read the companies once. */
export async function getGrowth(
  platform: PlatformContext,
  known?: PlatformOverview,
): Promise<PlatformGrowth> {
  const keys = lastMonths(new Date(), 12);
  const [events, created, overview] = await Promise.all([
    withSystem((tx) =>
      tx
        .select({
          businessId: subscriptionEvents.businessId,
          type: subscriptionEvents.type,
          monthlyPriceMinor: subscriptionEvents.monthlyPriceMinor,
          occurredAt: subscriptionEvents.occurredAt,
        })
        .from(subscriptionEvents)
        .innerJoin(businesses, eq(businesses.id, subscriptionEvents.businessId))
        .where(isNull(businesses.deletedAt)),
    ),
    withSystem((tx) =>
      tx.select({ createdAt: businesses.createdAt }).from(businesses).where(isNull(businesses.deletedAt)),
    ),
    known ?? getOverview(platform),
  ]);
  const mrr = mrrHistory(events, keys);
  // This month is today's figure, which also knows trials that turned into paying plans (Q103).
  mrr[mrr.length - 1] = { month: keys.at(-1)!, mrrMinor: overview.mrrMinor };
  return {
    currency: overview.currency,
    mrr,
    companies: companyGrowth(
      created.map((c) => c.createdAt),
      keys,
    ),
  };
}
