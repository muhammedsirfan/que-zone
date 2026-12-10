import { and, desc, eq, sql } from 'drizzle-orm';
import { auditLog, subscriptions, voiceWallets, walletLedger } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import type { Tx } from '@/server/db/with-actor';
import { ConflictError, NotFoundError } from '@/server/lib/errors';
import { assertCan, type ActorContext } from '@/server/services/permissions';
import type { PlatformContext } from '@/server/services/tenancy';
import { TopUpSchema } from '@/shared/schemas/billing';
import { STRINGS } from '@/shared/strings/en';
import { ManualPaymentProvider, SimulatedGatewayProvider, type PaymentProvider } from './payments';
import { callCharge } from './rules';

type Who = { actorType: 'staff' | 'platform' | 'system' | 'agent'; actorUserId: string | null };

export interface LedgerRow {
  id: string;
  kind: string;
  amountMinor: number;
  balanceAfterMinor: number;
  paymentRef: string | null;
  note: string | null;
  createdAt: Date;
}

/**
 * Adds a ledger row and moves the balance in the caller's transaction, under a row lock on the wallet, so
 * two charges at once cannot lose one (Q107). `moveBalance: false` records a usage charge only.
 */
export async function postLedger(
  tx: Tx,
  businessId: string,
  entry: {
    kind: 'topup' | 'call_charge' | 'usage_charge' | 'adjustment' | 'refund';
    amountMinor: number;
    moveBalance?: boolean;
    paymentRef?: string;
    note?: string;
    callSessionId?: string;
  } & Who,
): Promise<{ id: string; balanceAfterMinor: number }> {
  await tx.insert(voiceWallets).values({ businessId }).onConflictDoNothing();
  const [wallet] = await tx
    .select({ balance: voiceWallets.balanceMinor })
    .from(voiceWallets)
    .where(eq(voiceWallets.businessId, businessId))
    .for('update');
  const move = entry.moveBalance ?? true;
  const balanceAfterMinor = (wallet?.balance ?? 0) + (move ? entry.amountMinor : 0);
  if (move) {
    await tx
      .update(voiceWallets)
      .set({ balanceMinor: balanceAfterMinor })
      .where(eq(voiceWallets.businessId, businessId));
  }
  const [row] = await tx
    .insert(walletLedger)
    .values({
      businessId,
      kind: entry.kind,
      amountMinor: entry.amountMinor,
      balanceAfterMinor,
      paymentRef: entry.paymentRef,
      note: entry.note,
      callSessionId: entry.callSessionId,
      actorType: entry.actorType,
      actorUserId: entry.actorUserId,
    })
    .returning({ id: walletLedger.id });
  return { id: row!.id, balanceAfterMinor };
}

async function topUpWith(
  provider: PaymentProvider,
  businessId: string,
  amountMinor: number,
  who: Who,
  note: string | undefined,
): Promise<{ balanceAfterMinor: number; paymentRef: string }> {
  const payment = await provider.createTopUp({ businessId, amountMinor });
  if (payment.status !== 'paid') {
    throw new ConflictError('QZ_PAYMENT_FAILED', STRINGS.errors.QZ_PAYMENT_FAILED);
  }
  return withSystem(async (tx) => {
    const { id, balanceAfterMinor } = await postLedger(tx, businessId, {
      kind: 'topup',
      amountMinor,
      paymentRef: payment.ref,
      note,
      ...who,
    });
    await tx.insert(auditLog).values({
      businessId,
      ...who,
      action: 'billing.topup',
      entityType: 'wallet_ledger',
      entityId: id,
      after: { amountMinor, provider: provider.key, paymentRef: payment.ref },
    });
    return { balanceAfterMinor, paymentRef: payment.ref };
  });
}

/** A company admin tops up through the (simulated) card gateway. */
export async function topUp(actor: ActorContext, raw: unknown) {
  const { amount, note } = TopUpSchema.parse(raw);
  assertCan(actor, 'billing.topup');
  return topUpWith(
    SimulatedGatewayProvider,
    actor.businessId,
    amount,
    { actorType: 'staff', actorUserId: actor.userId },
    note,
  );
}

/** The platform owner records a payment received another way. */
export async function topUpByPlatform(platform: PlatformContext, businessId: string, raw: unknown) {
  const { amount, note } = TopUpSchema.parse(raw);
  await assertBusiness(businessId);
  return topUpWith(
    ManualPaymentProvider,
    businessId,
    amount,
    { actorType: 'platform', actorUserId: platform.userId },
    note,
  );
}

async function assertBusiness(businessId: string) {
  const rows = await withSystem((tx) =>
    tx.execute(sql`select 1 from businesses where id = ${businessId} and deleted_at is null`),
  );
  if ([...rows].length === 0) throw new NotFoundError();
}

/**
 * Charges a voice call (spec §9 Billing): prepaid takes it from the wallet; usage-based records it for the
 * next invoice without moving the balance. M21 calls this when a call ends.
 */
export async function chargeVoice(
  businessId: string,
  call: { seconds: number; callSessionId?: string },
): Promise<{ costMinor: number; ledgerId: string | null }> {
  return withSystem((tx) => chargeVoiceInTx(tx, businessId, call));
}

/** The same, inside the caller's transaction, so a call is marked ended and charged together (Q114). */
export async function chargeVoiceInTx(
  tx: Tx,
  businessId: string,
  call: { seconds: number; callSessionId?: string },
): Promise<{ costMinor: number; ledgerId: string | null }> {
  const [sub] = await tx
    .select({ mode: subscriptions.voiceBillingMode, rate: subscriptions.voiceRateMinorPerMin })
    .from(subscriptions)
    .where(eq(subscriptions.businessId, businessId));
  if (!sub) return { costMinor: 0, ledgerId: null };
  const costMinor = callCharge(call.seconds, sub.rate);
  if (costMinor === 0) return { costMinor, ledgerId: null };
  const prepaid = sub.mode === 'prepaid';
  const { id } = await postLedger(tx, businessId, {
    kind: prepaid ? 'call_charge' : 'usage_charge',
    amountMinor: -costMinor,
    moveBalance: prepaid,
    callSessionId: call.callSessionId,
    actorType: 'system',
    actorUserId: null,
  });
  return { costMinor, ledgerId: id };
}

export async function listLedger(businessId: string, limit = 25): Promise<LedgerRow[]> {
  return withSystem((tx) =>
    tx
      .select({
        id: walletLedger.id,
        kind: walletLedger.kind,
        amountMinor: walletLedger.amountMinor,
        balanceAfterMinor: walletLedger.balanceAfterMinor,
        paymentRef: walletLedger.paymentRef,
        note: walletLedger.note,
        createdAt: walletLedger.createdAt,
      })
      .from(walletLedger)
      .where(and(eq(walletLedger.businessId, businessId)))
      .orderBy(desc(walletLedger.createdAt))
      .limit(limit),
  );
}
