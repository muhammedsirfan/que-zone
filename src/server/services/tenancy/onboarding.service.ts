import { eq, sql } from 'drizzle-orm';
import { businesses } from '@/server/db/schema';
import { withActor } from '@/server/db/with-actor';
import { NotFoundError } from '@/server/lib/errors';
import * as audit from '@/server/services/audit';
import { assertCan, type ActorContext } from '@/server/services/permissions';
import { BrandingSchema, BusinessSettingsSchema } from '@/shared/schemas/tenancy';

export const ONBOARDING_STEPS = ['details', 'logo', 'colour', 'label', 'staff', 'ticket'] as const;
export type OnboardingStep = (typeof ONBOARDING_STEPS)[number];

export interface Onboarding {
  done: Record<OnboardingStep, boolean>;
  doneCount: number;
  total: number;
  dismissed: boolean;
  /** True when the dashboard should still show the "Get set up" card. */
  showCard: boolean;
}

/** The product's colour before a business picks its own (BrandingSchema). */
const DEFAULT_COLOUR = BrandingSchema.parse({}).colors.primary;

/**
 * The welcome checklist (Q126). Each step ticks itself from the data, so there is nothing to keep in step.
 * The label step counts a label design saved or chosen by someone in the business.
 */
export async function getOnboarding(actor: ActorContext): Promise<Onboarding> {
  assertCan(actor, 'business.settings.manage');
  return withActor(actor, async (tx) => {
    const [row] = await tx
      .select({
        settings: businesses.settings,
        branding: businesses.branding,
        // Written out with table names: a one-table select drops them from correlated subqueries.
        staff: sql<number>`(select count(*)::int from memberships m
          where m.business_id = businesses.id and m.is_active)`,
        tickets: sql<number>`(select count(*)::int from tickets t where t.business_id = businesses.id)`,
        labels: sql<number>`(select count(*)::int from audit_log a where a.business_id = businesses.id
          and a.action in ('label_preset.save', 'label_preset.default'))`,
      })
      .from(businesses)
      .where(eq(businesses.id, actor.businessId));
    if (!row) throw new NotFoundError();
    const branding = BrandingSchema.parse(row.branding);
    const settings = BusinessSettingsSchema.parse(row.settings);
    const done: Record<OnboardingStep, boolean> = {
      details: !!(branding.contact.phone || branding.contact.email),
      logo: !!(branding.logoPath || branding.logoUrl),
      colour: branding.colors.primary.toLowerCase() !== DEFAULT_COLOUR,
      label: row.labels > 0,
      staff: row.staff > 1,
      ticket: row.tickets > 0,
    };
    const doneCount = Object.values(done).filter(Boolean).length;
    const dismissed = !!settings.onboarding.dismissedAt;
    return {
      done,
      doneCount,
      total: ONBOARDING_STEPS.length,
      dismissed,
      showCard: !dismissed && doneCount < ONBOARDING_STEPS.length,
    };
  });
}

/** "Skip setup": the dashboard stops showing the card. The page stays open from Admin. */
export async function dismissOnboarding(actor: ActorContext): Promise<void> {
  assertCan(actor, 'business.settings.manage');
  await withActor(actor, async (tx) => {
    const at = new Date().toISOString();
    await tx
      .update(businesses)
      .set({
        settings: sql`jsonb_set(${businesses.settings}, '{onboarding}',
          coalesce(${businesses.settings} -> 'onboarding', '{}'::jsonb) || jsonb_build_object('dismissedAt', ${at}::text))`,
      })
      .where(eq(businesses.id, actor.businessId));
    await audit.record(tx, actor, 'business.onboarding_skipped', 'business', actor.businessId);
  });
}
