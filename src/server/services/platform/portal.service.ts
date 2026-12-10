import { and, desc, eq, gte, inArray, isNull, lt, sql } from 'drizzle-orm';
import {
  businesses,
  callSessions,
  invoices,
  notificationLog,
  platformAuditLog,
  subscriptionEvents,
  walletLedger,
} from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import { getEnv } from '@/server/env';
import { logger } from '@/server/lib/logger';
import type { PlatformContext } from '@/server/services/tenancy';
import { getOverview, type CompanyRow } from './platform.service';

/**
 * The super admin portal's lists (spec §5.4): every company's invoices, voice use and the platform's own actions.
 * Counts, sums, dates and names of companies only; never a customer, ticket or note.
 */

/** The menu's badges: two counts, cheap enough to read on every page. */
export async function getNavCounts(
  _platform: PlatformContext,
): Promise<{ companies: number; invoicesDue: number }> {
  const [row] = await withSystem((tx) =>
    tx.execute(sql`select
      (select count(*)::int from businesses where deleted_at is null) as companies,
      (select count(*)::int from invoices i join businesses b on b.id = i.business_id
        where b.deleted_at is null and i.status = 'open' and i.due_at < now()) as invoices_due`),
  );
  const counts = row as { companies: number; invoices_due: number } | undefined;
  return { companies: counts?.companies ?? 0, invoicesDue: counts?.invoices_due ?? 0 };
}

export type InvoiceFilter = 'due' | 'overdue' | 'paid' | 'all';

export interface PlatformInvoice {
  id: string;
  businessId: string;
  companyName: string;
  periodStart: string;
  periodEnd: string;
  totalMinor: number;
  currency: string;
  /** `overdue` is an open invoice past its due time. */
  status: 'open' | 'overdue' | 'paid' | 'void';
  dueAt: Date;
  paidAt: Date | null;
}

const INVOICE_LIMIT = 200;

export async function listAllInvoices(
  _platform: PlatformContext,
  filter: InvoiceFilter = 'all',
): Promise<PlatformInvoice[]> {
  const now = new Date();
  const rows = await withSystem((tx) =>
    tx
      .select({
        id: invoices.id,
        businessId: invoices.businessId,
        companyName: businesses.name,
        periodStart: invoices.periodStart,
        periodEnd: invoices.periodEnd,
        totalMinor: invoices.totalMinor,
        currency: invoices.currency,
        status: invoices.status,
        dueAt: invoices.dueAt,
        paidAt: invoices.paidAt,
      })
      .from(invoices)
      .innerJoin(businesses, eq(businesses.id, invoices.businessId))
      .where(
        and(
          isNull(businesses.deletedAt),
          filter === 'due' ? eq(invoices.status, 'open') : undefined,
          filter === 'overdue' ? and(eq(invoices.status, 'open'), lt(invoices.dueAt, now)) : undefined,
          filter === 'paid' ? eq(invoices.status, 'paid') : undefined,
        ),
      )
      .orderBy(desc(invoices.dueAt), desc(invoices.createdAt))
      .limit(INVOICE_LIMIT),
  );
  return rows.map((row) => ({
    ...row,
    status: row.status === 'open' && row.dueAt < now ? 'overdue' : (row.status as PlatformInvoice['status']),
  }));
}

export interface VoiceRow {
  company: CompanyRow;
  calls: number;
  minutes: number;
  costMinor: number;
  low: boolean;
  blocked: boolean;
}

/** Every company whose plan includes voice, with this month's calls (UTC month, like invoices). */
export async function getVoiceSummary(platform: PlatformContext): Promise<VoiceRow[]> {
  const { companies } = await getOverview(platform);
  const voice = companies.filter((c) => c.subscription && c.voiceFeature);
  if (voice.length === 0) return [];
  const now = new Date();
  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const usage = await withSystem((tx) =>
    tx
      .select({
        businessId: callSessions.businessId,
        calls: sql<number>`count(*)::int`,
        // Billed minutes: each call rounded up, as billing and the company's reports count them.
        minutes: sql<number>`coalesce(sum(ceil(coalesce(${callSessions.durationSeconds}, 0) / 60.0)), 0)::int`,
        cost: sql<number>`coalesce(sum(${callSessions.costMinor}), 0)::bigint`.mapWith(Number),
      })
      .from(callSessions)
      .where(
        and(
          inArray(
            callSessions.businessId,
            voice.map((c) => c.id),
          ),
          gte(callSessions.startedAt, since),
        ),
      )
      .groupBy(callSessions.businessId),
  );
  const byId = new Map(usage.map((u) => [u.businessId, u]));
  return voice.map((company) => {
    const u = byId.get(company.id);
    return {
      company,
      calls: u?.calls ?? 0,
      minutes: u?.minutes ?? 0,
      costMinor: u?.cost ?? 0,
      low: company.warnings.includes('low_balance'),
      blocked: company.warnings.includes('voice_blocked'),
    };
  });
}

export type ActivityKind = 'catalogue' | 'subscription' | 'wallet';

export interface ActivityRow {
  id: string;
  kind: ActivityKind;
  /** A subscription event type, a ledger kind or a platform audit action. */
  action: string;
  businessId: string | null;
  companyName: string | null;
  /** What it was about, for catalogue rows (`plan`, `business_type`). */
  entityType: string | null;
  amountMinor: number | null;
  byPlatform: boolean;
  occurredAt: Date;
}

const ACTIVITY_LIMIT = 300;

/**
 * What happened on the platform, newest first: catalogue changes, plan and status changes of companies, and
 * wallet payments recorded by the platform. Filtered by company and kind.
 */
export async function listActivity(
  _platform: PlatformContext,
  filter: { businessId?: string; kind?: ActivityKind } = {},
): Promise<ActivityRow[]> {
  const { businessId, kind } = filter;
  const want = (k: ActivityKind) => !kind || kind === k;
  const rows = await withSystem(async (tx) => {
    const catalogue =
      want('catalogue') && !businessId
        ? await tx
            .select({
              id: platformAuditLog.id,
              action: platformAuditLog.action,
              entityType: platformAuditLog.entityType,
              occurredAt: platformAuditLog.createdAt,
            })
            .from(platformAuditLog)
            .orderBy(desc(platformAuditLog.createdAt))
            .limit(ACTIVITY_LIMIT)
        : [];
    const subscription = want('subscription')
      ? await tx
          .select({
            id: subscriptionEvents.id,
            action: subscriptionEvents.type,
            businessId: subscriptionEvents.businessId,
            companyName: businesses.name,
            actorType: subscriptionEvents.actorType,
            occurredAt: subscriptionEvents.occurredAt,
          })
          .from(subscriptionEvents)
          .innerJoin(businesses, eq(businesses.id, subscriptionEvents.businessId))
          .where(businessId ? eq(subscriptionEvents.businessId, businessId) : undefined)
          .orderBy(desc(subscriptionEvents.occurredAt))
          .limit(ACTIVITY_LIMIT)
      : [];
    const wallet = want('wallet')
      ? await tx
          .select({
            id: walletLedger.id,
            action: walletLedger.kind,
            businessId: walletLedger.businessId,
            companyName: businesses.name,
            amountMinor: walletLedger.amountMinor,
            occurredAt: walletLedger.createdAt,
          })
          .from(walletLedger)
          .innerJoin(businesses, eq(businesses.id, walletLedger.businessId))
          .where(
            and(
              eq(walletLedger.actorType, 'platform'),
              businessId ? eq(walletLedger.businessId, businessId) : undefined,
            ),
          )
          .orderBy(desc(walletLedger.createdAt))
          .limit(ACTIVITY_LIMIT)
      : [];
    return { catalogue, subscription, wallet };
  });

  const all: ActivityRow[] = [
    ...rows.catalogue.map((r) => ({
      ...r,
      kind: 'catalogue' as const,
      businessId: null,
      companyName: null,
      amountMinor: null,
      byPlatform: true,
    })),
    ...rows.subscription.map(({ actorType, ...r }) => ({
      ...r,
      kind: 'subscription' as const,
      entityType: null,
      amountMinor: null,
      byPlatform: actorType === 'platform',
    })),
    ...rows.wallet.map((r) => ({ ...r, kind: 'wallet' as const, entityType: null, byPlatform: true })),
  ];
  return all.sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime()).slice(0, ACTIVITY_LIMIT);
}

export interface SystemStatus {
  /** `smtp`: the server took our login; `refused`: it is set but the login failed; `log`: none is set. */
  email: 'smtp' | 'refused' | 'log';
  /** Customer emails that failed in the last 7 days, and when the newest one failed. */
  failedEmails: { count: number; lastAt: Date | null };
  appBaseUrl: string;
  database: boolean;
  version: string;
  nodeVersion: string;
}

/** Read-only health of the platform (spec §5.4). Never a secret: only whether things are set and reachable. */
export async function getSystemStatus(_platform: PlatformContext): Promise<SystemStatus> {
  const env = getEnv();
  let database = false;
  try {
    await withSystem((tx) => tx.execute(sql`select 1`));
    database = true;
  } catch (error) {
    logger.error('platform system check: database unreachable', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  // Loaded on use: the notifications module depends on modules that depend on this one.
  const { verifyMailServer } = await import('@/server/services/notifications');
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [mailOk, failed] = await Promise.all([
    env.SMTP_HOST ? verifyMailServer() : Promise.resolve(false),
    withSystem((tx) =>
      tx
        .select({ count: sql<number>`count(*)::int`, lastAt: sql<Date | null>`max(${notificationLog.createdAt})` })
        .from(notificationLog)
        .where(and(eq(notificationLog.status, 'failed'), gte(notificationLog.createdAt, since))),
    ).catch(() => []),
  ]);
  const lastAt = failed[0]?.lastAt ?? null;
  return {
    email: !env.SMTP_HOST ? 'log' : mailOk ? 'smtp' : 'refused',
    failedEmails: { count: failed[0]?.count ?? 0, lastAt: lastAt ? new Date(lastAt) : null },
    appBaseUrl: env.APP_BASE_URL,
    database,
    version: process.env.npm_package_version ?? APP_VERSION,
    nodeVersion: process.version,
  };
}

/** Kept in step with package.json; `npm_package_version` is only set when started through pnpm. */
const APP_VERSION = '0.1.0';
