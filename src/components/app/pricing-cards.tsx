'use client';

import { Check } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { cn } from 'cn';
import { fmt } from '@/shared/strings/en';
import { planLines, type PlanFeaturesView } from './plan-lines';
import { useStrings } from './vocabulary';

export interface PricingPlan {
  id: string;
  name: string;
  description: string;
  features: PlanFeaturesView['features'];
  includedChats: number;
  includedVoiceMinutes: number;
  bands: { id: string; minStaff: number; maxStaff: number; monthlyPriceMinor: number; currency: string }[];
}

/** A whole price without decimals ("AED 249"), otherwise two ("AED 0.25"). */
function price(minor: number, currency: string): string {
  const whole = minor % 100 === 0;
  return new Intl.NumberFormat('en', {
    style: 'currency',
    currency,
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(minor / 100);
}

/**
 * The plans side by side (M35): pick the team size once, and every card shows its monthly price for it, what
 * it includes and what it does not. `current` marks the company's own plan and team size.
 */
export function PricingCards({
  plans,
  current,
  footer,
}: {
  plans: PricingPlan[];
  current?: { planId: string; minStaff: number };
  /** Shown under the cards, e.g. how to change plan. */
  footer?: React.ReactNode;
}) {
  const b = useStrings().billing;
  const groupId = useId();
  const sizes = useMemo(() => {
    const seen = new Map<string, { minStaff: number; maxStaff: number }>();
    for (const plan of plans)
      for (const band of plan.bands) seen.set(`${band.minStaff}-${band.maxStaff}`, band);
    return [...seen.values()].sort((x, y) => x.minStaff - y.minStaff);
  }, [plans]);
  const startSize = sizes.find((s) => s.minStaff === current?.minStaff) ?? sizes[0];
  // Two plans can have ranges that start alike ("1 to 3", "1 to 5"): a size is its whole range.
  const keyOf = (s: { minStaff: number; maxStaff: number }) => `${s.minStaff}-${s.maxStaff}`;
  const [sizeKey, setSizeKey] = useState(startSize ? keyOf(startSize) : '');
  const size = sizes.find((s) => keyOf(s) === sizeKey) ?? startSize;

  return (
    <div className="flex flex-col gap-6">
      {sizes.length > 1 ? (
        <div className="flex flex-wrap items-center gap-3">
          <span id={groupId} className="text-sm font-medium">
            {b.teamSize}
          </span>
          <div
            role="group"
            aria-labelledby={groupId}
            className="inline-flex flex-wrap rounded-xl border bg-muted p-1"
          >
            {sizes.map((s) => (
              <button
                key={keyOf(s)}
                type="button"
                aria-pressed={sizeKey === keyOf(s)}
                onClick={() => setSizeKey(keyOf(s))}
                className="min-h-9 rounded-lg px-4 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground aria-pressed:bg-card aria-pressed:text-foreground aria-pressed:shadow-card"
              >
                {fmt(b.staffRange, { min: s.minStaff, max: s.maxStaff })}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <ul className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {plans.map((plan) => {
          // The plan's band that covers the chosen team size.
          const band =
            plan.bands.find((x) => size && x.minStaff <= size.minStaff && x.maxStaff >= size.minStaff) ??
            plan.bands[0];
          const mine = current?.planId === plan.id;
          const lines = planLines(plan, b);
          return (
            <li
              key={plan.id}
              className={cn(
                'relative flex flex-col rounded-2xl border bg-card p-6 shadow-card',
                mine && 'border-primary ring-1 ring-primary',
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-bold tracking-tight">{plan.name}</h3>
                {mine ? (
                  <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-semibold text-primary-foreground">
                    {b.yourPlan}
                  </span>
                ) : null}
              </div>
              <p className="mt-1 text-sm text-muted-foreground md:min-h-[3.75rem]">{plan.description}</p>
              <p className="mt-5 flex items-baseline gap-1.5">
                {band ? (
                  <>
                    <span className="text-4xl font-bold tracking-tight tabular-nums">
                      {price(band.monthlyPriceMinor, band.currency)}
                    </span>
                    <span className="text-sm text-muted-foreground">{b.perMonth}</span>
                  </>
                ) : (
                  <span className="text-sm text-muted-foreground">{b.notForSize}</span>
                )}
              </p>
              {band ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  {fmt(b.forStaff, { min: band.minStaff, max: band.maxStaff })}
                </p>
              ) : null}
              <ul className="mt-6 flex flex-col gap-2.5 border-t pt-5 text-sm">
                {lines.map((line) => (
                  <li key={line} className="flex gap-2.5">
                    <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      {footer}
    </div>
  );
}
