import { eq, sql } from 'drizzle-orm';
import { businesses, invoices, subscriptions } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';
import {
  chargeVoice,
  listPlans,
  runBilling,
  startSubscription,
  topUpByPlatform,
} from '@/server/services/billing';
import { makePlatformContext } from '@/server/services/tenancy';

/** Demo plans so the Super Admin overview has something to show (M20). Runs once per company. */
const SUBSCRIPTIONS: {
  slug: string;
  plan: 'basic' | 'standard' | 'premium';
  band: number;
  trialDays: number;
  extra?: string;
}[] = [
  { slug: 'laptops', plan: 'premium', band: 1, trialDays: 0, extra: 'wallet' },
  { slug: 'autocare', plan: 'premium', band: 1, trialDays: 14 },
  // Voice with a low balance: the demo's 6-minute call pushes it into auto-block (spec §12, §13 step 10).
  { slug: 'mobile', plan: 'premium', band: 1, trialDays: 0 },
  { slug: 'coolfix', plan: 'basic', band: 1, trialDays: 0, extra: 'overdue' },
  { slug: 'demo', plan: 'standard', band: 1, trialDays: 30 },
  { slug: 'vehicles', plan: 'basic', band: 1, trialDays: 3 },
];

export async function seedBilling(platformUserId: string): Promise<void> {
  const platform = makePlatformContext(platformUserId);
  const plans = await listPlans();
  for (const spec of SUBSCRIPTIONS) {
    const [row] = await withSystem((tx) =>
      tx
        .select({ id: businesses.id, sub: subscriptions.id })
        .from(businesses)
        .leftJoin(subscriptions, eq(subscriptions.businessId, businesses.id))
        .where(eq(businesses.slug, spec.slug)),
    );
    if (!row || row.sub) continue;
    const plan = plans.find((p) => p.key === spec.plan);
    if (!plan) throw new Error(`plan ${spec.plan} missing (run db:migrate)`);
    await startSubscription(platform, row.id, {
      planId: plan.id,
      bandId: plan.bands[spec.band]!.id,
      trialDays: spec.trialDays,
    });
    if (spec.extra === 'wallet') {
      await topUpByPlatform(platform, row.id, { amount: '250', note: 'Opening balance' });
      await chargeVoice(row.id, { seconds: 300 });
      await chargeVoice(row.id, { seconds: 95 });
    }
    if (spec.extra === 'overdue') {
      const { id } = await runBilling(platform, row.id);
      await withSystem((tx) =>
        tx
          .update(invoices)
          // Last month's invoice, so its period ends before it fell due.
          .set({
            periodStart: sql`${invoices.periodStart} - interval '1 month'`,
            periodEnd: sql`${invoices.periodEnd} - interval '1 month'`,
            dueAt: sql`now() - interval '3 days'`,
          })
          .where(eq(invoices.id, id)),
      );
    }
    process.stdout.write(`${spec.slug}: ${spec.plan} plan\n`);
  }
}
