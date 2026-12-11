import { and, asc, desc, eq, gt, isNull, lt, max, sql } from 'drizzle-orm';
import {
  auditLog,
  businesses,
  invoices,
  memberships,
  planBands,
  plans,
  platformAuditLog,
  subscriptionEvents,
  subscriptions,
  voiceWallets,
  walletLedger,
} from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import type { Tx } from '@/server/db/with-actor';
import { ConflictError, NotFoundError } from '@/server/lib/errors';
import { assertCan, type ActorContext } from '@/server/services/permissions';
import type { PlatformContext } from '@/server/services/tenancy';
import {
  BandSchema,
  ChangePlanSchema,
  ExtendTrialSchema,
  PlanFeaturesSchema,
  PlanSchema,
  StartSubscriptionSchema,
  VoiceSettingsSchema,
  type PlanFeatures,
} from '@/shared/schemas/billing';
import { STRINGS } from '@/shared/strings/en';
import { bandsOverlap, dayAfter, entitlements, periodFrom, type Entitlements } from './rules';
import { periodUsage } from './usage';
import { listLedger, type LedgerRow } from './wallet.service';

const DAY = 86_400_000;
const today = () => new Date().toISOString().slice(0, 10);

// ---------------------------------------------------------------- plans

export interface PlanBand {
  id: string;
  minStaff: number;
  maxStaff: number;
  monthlyPriceMinor: number;
  currency: string;
  isActive: boolean;
}

export interface Plan {
  id: string;
  key: string;
  name: string;
  description: string;
  features: PlanFeatures;
  isActive: boolean;
  includedChats: number;
  includedVoiceMinutes: number;
  chatPriceMinor: number;
  bands: PlanBand[];
}

/** Every plan with its bands, for the platform and for a company's billing page. Global data. */
export async function listPlans(): Promise<Plan[]> {
  return withSystem(async (tx) => {
    const planRows = await tx.select().from(plans).orderBy(asc(plans.position));
    const bandRows = await tx.select().from(planBands).orderBy(asc(planBands.minStaff));
    return planRows.map((plan) => ({
      id: plan.id,
      key: plan.key,
      name: plan.name,
      description: plan.description,
      features: PlanFeaturesSchema.parse(plan.features),
      isActive: plan.isActive,
      includedChats: plan.includedChats,
      includedVoiceMinutes: plan.includedVoiceMinutes,
      chatPriceMinor: plan.chatPriceMinor,
      bands: bandRows
        .filter((band) => band.planId === plan.id)
        .map(({ id, minStaff, maxStaff, monthlyPriceMinor, currency, isActive }) => ({
          id,
          minStaff,
          maxStaff,
          monthlyPriceMinor,
          currency,
          isActive,
        })),
    }));
  });
}

async function planAudit(tx: Tx, platform: PlatformContext, action: string, id: string, after: unknown) {
  await tx.insert(platformAuditLog).values({
    actorUserId: platform.userId,
    action,
    entityType: 'plan',
    entityId: id,
    after: after ?? null,
  });
}

export async function savePlan(platform: PlatformContext, raw: unknown): Promise<void> {
  const { id, chat, voice, phone, reportsExport, chatPrice, ...values } = PlanSchema.parse(raw);
  await withSystem(async (tx) => {
    const [row] = await tx
      .update(plans)
      .set({ ...values, chatPriceMinor: chatPrice, features: { chat, voice, phone, reportsExport } })
      .where(eq(plans.id, id))
      .returning({ id: plans.id });
    if (!row) throw new NotFoundError();
    await planAudit(tx, platform, 'plan.update', id, {
      ...values,
      chatPrice,
      chat,
      voice,
      phone,
      reportsExport,
    });
  });
}

/** Adds or changes a price band. Bands of one plan may not overlap (spec §6.5). */
export async function saveBand(platform: PlatformContext, raw: unknown): Promise<{ id: string }> {
  const { id, planId, monthlyPrice, ...values } = BandSchema.parse(raw);
  return withSystem(async (tx) => {
    const others = await tx.select().from(planBands).where(eq(planBands.planId, planId)).for('update');
    if (
      others.length === 0 &&
      !(await tx.select({ id: plans.id }).from(plans).where(eq(plans.id, planId))).length
    ) {
      throw new NotFoundError();
    }
    const next = [...others.filter((b) => b.id !== id), { id: id ?? 'new', ...values, monthlyPriceMinor: 0 }];
    if (bandsOverlap(next)) throw new ConflictError('QZ_BAND_OVERLAP', STRINGS.errors.QZ_BAND_OVERLAP);
    const set = { ...values, monthlyPriceMinor: monthlyPrice };
    const [row] = id
      ? await tx
          .update(planBands)
          .set(set)
          .where(and(eq(planBands.id, id), eq(planBands.planId, planId)))
          .returning({ id: planBands.id })
      : await tx
          .insert(planBands)
          .values({ ...set, planId })
          .returning({ id: planBands.id });
    if (!row) throw new NotFoundError();
    await planAudit(tx, platform, id ? 'plan.band_update' : 'plan.band_create', planId, {
      bandId: row.id,
      ...set,
    });
    return row;
  });
}

// ---------------------------------------------------------------- subscriptions

type Who = { actorType: 'platform' | 'system'; actorUserId: string | null };
const byPlatform = (platform: PlatformContext): Who => ({
  actorType: 'platform',
  actorUserId: platform.userId,
});

/** Platform actions go into the company's own audit log, actor type `platform` (Q71, Q106). */
async function companyAudit(
  tx: Tx,
  who: Who,
  businessId: string,
  action: string,
  before: Record<string, unknown> | undefined,
  after: Record<string, unknown>,
) {
  await tx.insert(auditLog).values({
    businessId,
    ...who,
    action,
    entityType: 'subscription',
    entityId: businessId,
    before: before ?? null,
    after,
  });
}

async function findBand(tx: Tx, planId: string, bandId: string) {
  const [band] = await tx
    .select({ id: planBands.id, price: planBands.monthlyPriceMinor })
    .from(planBands)
    .innerJoin(plans, eq(plans.id, planBands.planId))
    .where(
      and(
        eq(planBands.id, bandId),
        eq(planBands.planId, planId),
        eq(planBands.isActive, true),
        eq(plans.isActive, true),
      ),
    );
  if (!band) throw new NotFoundError();
  return band;
}

/** Starts a subscription inside the caller's transaction (new company, or one made without). */
export async function startSubscriptionInTx(
  tx: Tx,
  businessId: string,
  raw: unknown,
  who: Who,
): Promise<void> {
  const { planId, bandId, trialDays } = StartSubscriptionSchema.parse(raw);
  const band = await findBand(tx, planId, bandId);
  const [existing] = await tx
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(eq(subscriptions.businessId, businessId));
  if (existing) throw new ConflictError('QZ_HAS_SUBSCRIPTION', STRINGS.errors.QZ_HAS_SUBSCRIPTION);
  const period = periodFrom(today());
  const trialEndsAt = trialDays > 0 ? new Date(Date.now() + trialDays * DAY) : null;
  await tx.insert(subscriptions).values({
    businessId,
    planId,
    bandId,
    status: trialEndsAt ? 'trialing' : 'active',
    trialEndsAt,
    currentPeriodStart: period.start,
    currentPeriodEnd: period.end,
  });
  await tx.insert(voiceWallets).values({ businessId }).onConflictDoNothing();
  await tx.insert(subscriptionEvents).values({
    businessId,
    type: trialEndsAt ? 'trial_started' : 'created',
    toPlanId: planId,
    toBandId: bandId,
    monthlyPriceMinor: band.price,
    ...who,
  });
  await companyAudit(tx, who, businessId, 'subscription.start', undefined, { planId, bandId, trialDays });
}

export async function startSubscription(platform: PlatformContext, businessId: string, raw: unknown) {
  await withSystem((tx) => startSubscriptionInTx(tx, businessId, raw, byPlatform(platform)));
}

async function lockSubscription(tx: Tx, businessId: string) {
  const [sub] = await tx
    .select()
    .from(subscriptions)
    .where(eq(subscriptions.businessId, businessId))
    .for('update');
  if (!sub) throw new ConflictError('QZ_NO_SUBSCRIPTION', STRINGS.errors.QZ_NO_SUBSCRIPTION);
  return sub;
}

/** Moves a company to another plan or band. A downgrade below the staff count is allowed (Q64). */
export async function changePlan(platform: PlatformContext, businessId: string, raw: unknown) {
  const { planId, bandId } = ChangePlanSchema.parse(raw);
  const who = byPlatform(platform);
  await withSystem(async (tx) => {
    const sub = await lockSubscription(tx, businessId);
    const band = await findBand(tx, planId, bandId);
    await tx.update(subscriptions).set({ planId, bandId }).where(eq(subscriptions.id, sub.id));
    await tx.insert(subscriptionEvents).values({
      businessId,
      type: planId === sub.planId ? 'band_changed' : 'plan_changed',
      fromPlanId: sub.planId,
      toPlanId: planId,
      fromBandId: sub.bandId,
      toBandId: bandId,
      monthlyPriceMinor: band.price,
      ...who,
    });
    await companyAudit(
      tx,
      who,
      businessId,
      'subscription.change',
      { planId: sub.planId, bandId: sub.bandId },
      {
        planId,
        bandId,
      },
    );
  });
}

export async function extendTrial(platform: PlatformContext, businessId: string, raw: unknown) {
  const { days } = ExtendTrialSchema.parse(raw);
  const who = byPlatform(platform);
  await withSystem(async (tx) => {
    const sub = await lockSubscription(tx, businessId);
    // Only a trial can be extended: doing it to a paying company would quietly stop its billing.
    if (sub.status !== 'trialing') throw new ConflictError('QZ_NOT_TRIAL', STRINGS.errors.QZ_NOT_TRIAL);
    const from = Math.max(Date.now(), sub.trialEndsAt?.getTime() ?? 0);
    const trialEndsAt = new Date(from + days * DAY);
    await tx
      .update(subscriptions)
      .set({ status: 'trialing', trialEndsAt })
      .where(eq(subscriptions.id, sub.id));
    await tx.insert(subscriptionEvents).values({ businessId, type: 'trial_extended', ...who });
    await companyAudit(
      tx,
      who,
      businessId,
      'subscription.trial',
      { trialEndsAt: sub.trialEndsAt },
      { trialEndsAt },
    );
  });
}

async function setStatus(platform: PlatformContext, businessId: string, status: 'suspended' | 'active') {
  const who = byPlatform(platform);
  await withSystem(async (tx) => {
    const sub = await lockSubscription(tx, businessId);
    await tx.update(subscriptions).set({ status }).where(eq(subscriptions.id, sub.id));
    await tx.insert(subscriptionEvents).values({
      businessId,
      type: status === 'suspended' ? 'suspended' : 'reactivated',
      ...who,
    });
    await companyAudit(
      tx,
      who,
      businessId,
      status === 'suspended' ? 'subscription.suspend' : 'subscription.reactivate',
      { status: sub.status },
      { status },
    );
  });
}

export const suspend = (platform: PlatformContext, businessId: string) =>
  setStatus(platform, businessId, 'suspended');
export const reactivate = (platform: PlatformContext, businessId: string) =>
  setStatus(platform, businessId, 'active');

export async function setVoiceSettings(platform: PlatformContext, businessId: string, raw: unknown) {
  const input = VoiceSettingsSchema.parse(raw);
  const who = byPlatform(platform);
  const values = {
    voiceBillingMode: input.voiceBillingMode,
    voiceRateMinorPerMin: input.voiceRate,
    lowBalanceThresholdMinor: input.lowBalanceThreshold,
    autoBlock: input.autoBlock,
    usageCapMinor: input.usageCap ?? null,
  };
  await withSystem(async (tx) => {
    const sub = await lockSubscription(tx, businessId);
    await tx.update(subscriptions).set(values).where(eq(subscriptions.id, sub.id));
    await companyAudit(
      tx,
      who,
      businessId,
      'subscription.voice',
      {
        voiceBillingMode: sub.voiceBillingMode,
        voiceRateMinorPerMin: sub.voiceRateMinorPerMin,
        lowBalanceThresholdMinor: sub.lowBalanceThresholdMinor,
        autoBlock: sub.autoBlock,
        usageCapMinor: sub.usageCapMinor,
      },
      values,
    );
  });
}

// ---------------------------------------------------------------- entitlements

/** Usage charges not yet on an invoice: those after the last invoice was made. */
async function unbilledUsage(tx: Tx, businessId: string): Promise<number> {
  const [last] = await tx
    .select({ at: max(invoices.createdAt) })
    .from(invoices)
    .where(eq(invoices.businessId, businessId));
  const [row] = await tx
    .select({ total: sql<number>`coalesce(-sum(${walletLedger.amountMinor}), 0)::bigint` })
    .from(walletLedger)
    .where(
      and(
        eq(walletLedger.businessId, businessId),
        eq(walletLedger.kind, 'usage_charge'),
        last?.at ? gt(walletLedger.createdAt, last.at) : undefined,
      ),
    );
  return Number(row?.total ?? 0);
}

export interface SubscriptionInfo {
  planId: string;
  planName: string;
  bandId: string;
  minStaff: number;
  maxStaff: number;
  monthlyPriceMinor: number;
  currency: string;
  storedStatus: string;
  trialEndsAt: Date | null;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  voiceBillingMode: string;
  voiceRateMinorPerMin: number;
  lowBalanceThresholdMinor: number;
  autoBlock: boolean;
  usageCapMinor: number | null;
  chatPriceMinor: number;
}

export interface BillingState {
  subscription: SubscriptionInfo | null;
  entitlements: Entitlements;
  unbilledUsageMinor: number;
}

/** Everything billing knows about one business, in one read. Privileged, holds no customer data. */
export async function getBillingState(
  businessId: string,
  options: { lastTicketAt?: Date | null } = {},
): Promise<BillingState> {
  return withSystem(async (tx) => {
    const [row] = await tx
      .select({
        planId: subscriptions.planId,
        planName: plans.name,
        features: plans.features,
        includedChats: plans.includedChats,
        includedVoiceMinutes: plans.includedVoiceMinutes,
        chatPriceMinor: plans.chatPriceMinor,
        bandId: subscriptions.bandId,
        minStaff: planBands.minStaff,
        maxStaff: planBands.maxStaff,
        monthlyPriceMinor: planBands.monthlyPriceMinor,
        currency: planBands.currency,
        storedStatus: subscriptions.status,
        trialEndsAt: subscriptions.trialEndsAt,
        currentPeriodStart: subscriptions.currentPeriodStart,
        currentPeriodEnd: subscriptions.currentPeriodEnd,
        voiceBillingMode: subscriptions.voiceBillingMode,
        voiceRateMinorPerMin: subscriptions.voiceRateMinorPerMin,
        lowBalanceThresholdMinor: subscriptions.lowBalanceThresholdMinor,
        autoBlock: subscriptions.autoBlock,
        usageCapMinor: subscriptions.usageCapMinor,
      })
      .from(subscriptions)
      .innerJoin(plans, eq(plans.id, subscriptions.planId))
      .innerJoin(planBands, eq(planBands.id, subscriptions.bandId))
      .where(eq(subscriptions.businessId, businessId));
    const [staff] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(memberships)
      .where(and(eq(memberships.businessId, businessId), eq(memberships.isActive, true)));
    const [wallet] = await tx
      .select({ balance: voiceWallets.balanceMinor })
      .from(voiceWallets)
      .where(eq(voiceWallets.businessId, businessId));
    const [overdue] = await tx
      .select({ id: invoices.id })
      .from(invoices)
      .where(
        and(eq(invoices.businessId, businessId), eq(invoices.status, 'open'), lt(invoices.dueAt, new Date())),
      )
      .limit(1);
    const usage = row ? await unbilledUsage(tx, businessId) : 0;
    const used = row ? await periodUsage(tx, businessId, row.currentPeriodStart) : undefined;
    const { features, includedChats, includedVoiceMinutes, ...subscription } = row ?? { features: {} };
    const included =
      includedChats === undefined ? undefined : { chats: includedChats, voiceMinutes: includedVoiceMinutes! };
    return {
      subscription: row ? (subscription as SubscriptionInfo) : null,
      unbilledUsageMinor: usage,
      entitlements: entitlements({
        now: new Date(),
        subscription: row
          ? {
              status: row.storedStatus,
              trialEndsAt: row.trialEndsAt,
              voiceBillingMode: row.voiceBillingMode,
              lowBalanceThresholdMinor: row.lowBalanceThresholdMinor,
              autoBlock: row.autoBlock,
              usageCapMinor: row.usageCapMinor,
            }
          : null,
        features: PlanFeaturesSchema.parse(features),
        included,
        used,
        maxStaff: row?.maxStaff ?? null,
        staffCount: staff?.n ?? 0,
        balanceMinor: wallet?.balance ?? 0,
        unbilledUsageMinor: usage,
        hasOverdueInvoice: !!overdue,
        lastTicketAt: options.lastTicketAt,
      }),
    };
  });
}

/** Whether the company's plan, status and credits let customers chat with the AI now (M34). */
export async function isChatOpen(businessId: string): Promise<boolean> {
  return !(await getEntitlements(businessId)).chatBlocked;
}

/** What the business may do now (spec §5.3). The staff layout calls it once per request. */
export async function getEntitlements(businessId: string): Promise<Entitlements> {
  return (await getBillingState(businessId)).entitlements;
}

/** Refuses another active staff member beyond the plan's band (spec §7, Q64). */
export async function assertStaffRoom(businessId: string): Promise<void> {
  const { managed, staffLimit, staffCount } = await getEntitlements(businessId);
  if (managed && staffLimit !== null && staffCount >= staffLimit) {
    throw new ConflictError(
      'QZ_PLAN_LIMIT',
      STRINGS.errors.QZ_PLAN_LIMIT.replace('{limit}', String(staffLimit)),
    );
  }
}

// ---------------------------------------------------------------- invoices

export interface Invoice {
  id: string;
  periodStart: string;
  periodEnd: string;
  subscriptionMinor: number;
  voiceUsageMinor: number;
  totalMinor: number;
  currency: string;
  /** `overdue` is an open invoice past its due date (Q104). */
  status: 'open' | 'paid' | 'void' | 'overdue';
  dueAt: Date;
  paidAt: Date | null;
}

export async function listInvoices(businessId: string): Promise<Invoice[]> {
  const rows = await withSystem((tx) =>
    tx
      .select()
      .from(invoices)
      .where(eq(invoices.businessId, businessId))
      .orderBy(desc(invoices.periodStart), desc(invoices.createdAt)),
  );
  const now = Date.now();
  return rows.map((row) => ({
    id: row.id,
    periodStart: row.periodStart,
    periodEnd: row.periodEnd,
    subscriptionMinor: row.subscriptionMinor,
    voiceUsageMinor: row.voiceUsageMinor,
    totalMinor: row.totalMinor,
    currency: row.currency,
    status:
      row.status === 'open' && row.dueAt.getTime() < now ? 'overdue' : (row.status as Invoice['status']),
    dueAt: row.dueAt,
    paidAt: row.paidAt,
  }));
}

/** Bills the current period (Q104): band price plus usage-based voice; the period moves on a month. */
export async function runBilling(platform: PlatformContext, businessId: string): Promise<{ id: string }> {
  const who = byPlatform(platform);
  return withSystem(async (tx) => {
    const sub = await lockSubscription(tx, businessId);
    const [band] = await tx
      .select({ price: planBands.monthlyPriceMinor, currency: planBands.currency })
      .from(planBands)
      .where(eq(planBands.id, sub.bandId));
    const usage = await unbilledUsage(tx, businessId);
    const subscriptionMinor = sub.status === 'trialing' ? 0 : (band?.price ?? 0);
    const [invoice] = await tx
      .insert(invoices)
      .values({
        businessId,
        periodStart: sub.currentPeriodStart,
        periodEnd: sub.currentPeriodEnd,
        subscriptionMinor,
        voiceUsageMinor: usage,
        totalMinor: subscriptionMinor + usage,
        currency: band?.currency ?? 'AED',
        dueAt: new Date(Date.now() + 7 * DAY),
      })
      .returning({ id: invoices.id });
    const next = periodFrom(dayAfter(sub.currentPeriodEnd));
    await tx
      .update(subscriptions)
      .set({ currentPeriodStart: next.start, currentPeriodEnd: next.end })
      .where(eq(subscriptions.id, sub.id));
    await companyAudit(tx, who, businessId, 'invoice.create', undefined, {
      invoiceId: invoice!.id,
      totalMinor: subscriptionMinor + usage,
    });
    return invoice!;
  });
}

export async function markInvoicePaid(platform: PlatformContext, invoiceId: string): Promise<void> {
  const who = byPlatform(platform);
  await withSystem(async (tx) => {
    const [row] = await tx
      .update(invoices)
      .set({ status: 'paid', paidAt: new Date() })
      .where(and(eq(invoices.id, invoiceId), eq(invoices.status, 'open')))
      .returning({ businessId: invoices.businessId });
    if (!row) throw new NotFoundError();
    await companyAudit(tx, who, row.businessId, 'invoice.paid', undefined, { invoiceId });
  });
}

// ---------------------------------------------------------------- company billing page

export interface BillingView extends BillingState {
  invoices: Invoice[];
  ledger: LedgerRow[];
  plans: Plan[];
}

/** The company admin's billing page (spec §8 Billing). */
export async function getBillingView(actor: ActorContext): Promise<BillingView> {
  assertCan(actor, 'billing.read');
  const [state, invoiceList, ledger, planList] = await Promise.all([
    getBillingState(actor.businessId),
    listInvoices(actor.businessId),
    listLedger(actor.businessId),
    listPlans(),
  ]);
  return { ...state, invoices: invoiceList, ledger, plans: planList.filter((p) => p.isActive) };
}

/** Businesses that exist, for the platform's "start a subscription" choice. */
export async function businessExists(businessId: string): Promise<boolean> {
  const rows = await withSystem((tx) =>
    tx
      .select({ id: businesses.id })
      .from(businesses)
      .where(and(eq(businesses.id, businessId), isNull(businesses.deletedAt))),
  );
  return rows.length > 0;
}
