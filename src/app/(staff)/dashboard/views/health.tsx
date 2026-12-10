import { ChevronRight, CreditCard, Phone, Rocket, Users } from 'lucide-react';
import Link from 'next/link';
import { cn } from 'cn';
import { getStrings } from '@/server/auth/words';
import { getBillingState } from '@/server/services/billing';
import type { ActorContext } from '@/server/services/permissions';
import { getOnboarding } from '@/server/services/tenancy';
import { daysBetween } from '@/shared/domain/dashboard';
import { toZonedInput } from '@/shared/domain/dates';
import { formatMoney } from '@/shared/domain/money';
import { can } from '@/shared/permissions/can';
import { fmt } from '@/shared/strings/en';

interface Item {
  key: string;
  href: string;
  icon: React.ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  label: string;
  value: string;
  warn?: boolean;
}

/**
 * The admin's account at a glance (spec §5.3): the plan always; staff, voice balance and setup only when they
 * need attention. Each links to the page where it is dealt with.
 */
export async function Health({
  actor,
  timezone,
  today,
}: {
  actor: ActorContext;
  timezone: string;
  today: string;
}) {
  const STRINGS = await getStrings();
  const text = STRINGS.dashboard.health;
  const [billing, onboarding] = await Promise.all([
    can(actor, 'billing.read') ? getBillingState(actor.businessId) : null,
    can(actor, 'business.settings.manage') ? getOnboarding(actor) : null,
  ]);

  const items: Item[] = [];
  const sub = billing?.subscription;
  const ent = billing?.entitlements;
  if (sub && ent) {
    const status = STRINGS.billing.statuses[ent.status];
    let value = `${fmt(text.plan, { plan: sub.planName })} · ${status}`;
    if (ent.status === 'trialing' && sub.trialEndsAt) {
      const left = daysBetween(today, toZonedInput(sub.trialEndsAt, timezone).slice(0, 10));
      value = `${fmt(text.plan, { plan: sub.planName })} · ${left <= 0 ? text.trialLastDay : fmt(text.trialLeft, { days: left })}`;
    }
    const warnings = new Set(ent.warnings);
    items.push({
      key: 'plan',
      href: '/admin/billing',
      icon: CreditCard,
      label: text.status,
      value,
      warn: warnings.has('trial_ending') || warnings.has('trial_ended') || warnings.has('payment_due'),
    });
    if (ent.staffLimit !== null && ent.staffCount >= ent.staffLimit) {
      items.push({
        key: 'staff',
        href: '/admin/users',
        icon: Users,
        label: text.staff,
        value: fmt(text.staffOf, { count: ent.staffCount, limit: ent.staffLimit }),
        warn: warnings.has('over_limit'),
      });
    }
    if (ent.features.voice && (warnings.has('low_balance') || warnings.has('voice_blocked'))) {
      items.push({
        key: 'voice',
        href: '/admin/billing',
        icon: Phone,
        label: text.voice,
        value: formatMoney(ent.balanceMinor, sub.currency),
        warn: true,
      });
    }
  }
  if (onboarding?.showCard) {
    items.push({
      key: 'setup',
      href: '/welcome',
      icon: Rocket,
      label: text.setup,
      value: fmt(text.setupOf, { done: onboarding.doneCount, total: onboarding.total }),
    });
  }
  if (items.length === 0) return null;

  return (
    <section aria-label={text.title} className="rounded-2xl border bg-card shadow-card">
      <ul className="grid divide-y sm:grid-cols-2 sm:divide-y-0 lg:flex lg:divide-x">
        {items.map((item) => (
          <li key={item.key} className="min-w-0 lg:flex-1">
            <Link
              href={item.href}
              className="flex min-h-14 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50"
            >
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-lg',
                  item.warn ? 'bg-warning-surface text-warning' : 'bg-primary/10 text-primary',
                )}
              >
                <item.icon aria-hidden className="size-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs text-muted-foreground">{item.label}</span>
                <span className="block truncate text-sm font-medium">{item.value}</span>
              </span>
              <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
