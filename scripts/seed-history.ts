import { and, eq, gt, sql } from 'drizzle-orm';
import { businesses, subscriptionEvents } from '@/server/db/schema';
import { withSystem } from '@/server/db/system';

/**
 * DEVELOPMENT seed only (M22, Q123): the demo companies were all made today, so the platform's MRR and growth
 * charts would show one month. This moves each company's creation and its first paid subscription event back.
 * Each date is set to its target age only when it is younger, so a second run changes nothing.
 */
const AGE_DAYS: Record<string, number> = {
  demo: 330,
  vehicles: 300,
  other: 270,
  laptops: 180,
  mobile: 120,
  coolfix: 90,
  autocare: 20,
};

export async function seedHistory(ages: Record<string, number> = AGE_DAYS): Promise<void> {
  await withSystem(async (tx) => {
    for (const [slug, days] of Object.entries(ages)) {
      const target = sql`now() - make_interval(days => ${days})`;
      const moved = await tx
        .update(businesses)
        .set({ createdAt: target })
        .where(and(eq(businesses.slug, slug), gt(businesses.createdAt, target)))
        .returning({ id: businesses.id });
      if (moved.length === 0) continue;
      // A paid plan started when the company did; trials stay where they are, their end date is real.
      await tx
        .update(subscriptionEvents)
        .set({ occurredAt: target })
        .where(and(eq(subscriptionEvents.businessId, moved[0]!.id), eq(subscriptionEvents.type, 'created')));
    }
  });
  process.stdout.write('company history backdated\n');
}
