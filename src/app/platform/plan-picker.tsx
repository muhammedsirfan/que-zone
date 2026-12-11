'use client';

import { AlertTriangle, Check, Minus } from 'lucide-react';
import { useId, useState } from 'react';
import { cn } from 'cn';
import { planLines, type PlanFeaturesView } from '@/components/app/plan-lines';
import { formatMoney } from '@/shared/domain/money';
import { fmt, STRINGS } from '@/shared/strings/en';

export interface PickerPlan extends PlanFeaturesView {
  id: string;
  name: string;
  description: string;
  bands: { id: string; minStaff: number; maxStaff: number; monthlyPriceMinor: number; currency: string }[];
}

/**
 * The platform's plan choice (M36): pick Basic, Standard or Premium, then the team size, and read the quote.
 * Posts `planBand` = `planId:bandId`, the value the billing service has always taken. With `current`, it also
 * marks the company's plan and shows how the price changes.
 */
export function PlanPicker({
  plans,
  name = 'planBand',
  current,
  staffCount,
}: {
  plans: PickerPlan[];
  name?: string;
  current?: { planId: string; bandId: string; monthlyPriceMinor: number; currency: string };
  /** The company's active staff, to warn when the chosen team size is too small. */
  staffCount?: number;
}) {
  const text = STRINGS.platform.picker;
  const b = STRINGS.billing;
  const ids = useId();
  const first = plans.find((p) => p.id === current?.planId) ?? plans[0];
  const [planId, setPlanId] = useState(first?.id ?? '');
  const [bandId, setBandId] = useState(
    (current && first?.bands.find((x) => x.id === current.bandId)?.id) ?? first?.bands[0]?.id ?? '',
  );
  const plan = plans.find((p) => p.id === planId);
  const band = plan?.bands.find((x) => x.id === bandId);
  if (!plan || !band) return <p className="text-sm text-muted-foreground">{text.none}</p>;

  function choosePlan(next: PickerPlan) {
    setPlanId(next.id);
    // Keep the same team size when the new plan offers it.
    const same = next.bands.find((x) => x.minStaff === band?.minStaff) ?? next.bands[0];
    if (same) setBandId(same.id);
  }

  const money = (minor: number) => formatMoney(minor, band.currency);
  const lowest = (p: PickerPlan) => Math.min(...p.bands.map((x) => x.monthlyPriceMinor));
  const ai = planLines(plan, b).slice(b.baseFeatures.length);
  const unchanged = current && current.planId === plan.id && current.bandId === band.id;
  const diff = current ? band.monthlyPriceMinor - current.monthlyPriceMinor : 0;
  const tooSmall = staffCount !== undefined && staffCount > band.maxStaff;

  return (
    <div className="flex flex-col gap-6">
      <input type="hidden" name={name} value={`${plan.id}:${band.id}`} />

      <fieldset>
        <legend className="mb-3 text-sm font-semibold">{text.choosePlan}</legend>
        <div className="grid gap-3 md:grid-cols-3">
          {plans.map((p) => {
            const mine = current?.planId === p.id;
            return (
              <label key={p.id} className="relative block cursor-pointer">
                <input
                  type="radio"
                  name={`${ids}-plan`}
                  value={p.id}
                  checked={p.id === planId}
                  onChange={() => choosePlan(p)}
                  className="peer sr-only"
                />
                <div className="flex h-full flex-col rounded-2xl border-2 bg-card p-4 transition-colors peer-checked:border-primary peer-checked:bg-primary/5 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 hover:border-primary/50 peer-checked:hover:border-primary">
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-base font-bold tracking-tight">{p.name}</span>
                    {mine ? (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium">
                        {text.current}
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-1 text-sm text-muted-foreground">
                    {fmt(text.from, { price: money(lowest(p)) })}
                  </span>
                  <ul className="mt-3 flex flex-col gap-1.5 border-t pt-3 text-sm">
                    {planLines(p, b)
                      .slice(b.baseFeatures.length)
                      .map((line) => (
                        <li key={line.text} className={cn('flex gap-2', !line.on && 'text-muted-foreground')}>
                          {line.on ? (
                            <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                          ) : (
                            <Minus aria-hidden className="mt-0.5 size-4 shrink-0" />
                          )}
                          <span>
                            {line.on ? null : <span className="sr-only">{b.notIncludedPrefix}</span>}
                            {line.text}
                          </span>
                        </li>
                      ))}
                  </ul>
                </div>
              </label>
            );
          })}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{text.allPlans}</p>
      </fieldset>

      <fieldset>
        <legend className="mb-3 text-sm font-semibold">{text.chooseSize}</legend>
        <div className="flex flex-wrap gap-2">
          {plan.bands.map((x) => (
            <label key={x.id} className="cursor-pointer">
              <input
                type="radio"
                name={`${ids}-band`}
                value={x.id}
                checked={x.id === band.id}
                onChange={() => setBandId(x.id)}
                className="peer sr-only"
              />
              <span className="flex min-h-11 flex-col justify-center rounded-xl border-2 bg-card px-4 py-2 text-sm transition-colors peer-checked:border-primary peer-checked:bg-primary/5 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 hover:border-primary/50 peer-checked:hover:border-primary">
                <span className="font-semibold">
                  {fmt(b.staffRange, { min: x.minStaff, max: x.maxStaff })}
                </span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {fmt(text.perMonth, { price: money(x.monthlyPriceMinor) })}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <section aria-live="polite" className="rounded-2xl border bg-muted/50 p-5">
        <h3 className="text-sm font-semibold text-muted-foreground">{text.quote}</h3>
        <div className="mt-2 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
          <p className="text-lg font-bold tracking-tight">
            {fmt(text.quoteLine, {
              plan: plan.name,
              staff: fmt(b.staffRange, { min: band.minStaff, max: band.maxStaff }),
            })}
          </p>
          <p className="flex items-baseline gap-1.5">
            <span className="text-3xl font-bold tracking-tight tabular-nums">
              {money(band.monthlyPriceMinor)}
            </span>
            <span className="text-sm text-muted-foreground">{b.perMonth}</span>
          </p>
        </div>
        {current ? (
          <p className="mt-1 text-sm text-muted-foreground">
            {unchanged
              ? text.unchanged
              : diff === 0
                ? text.samePrice
                : fmt(diff > 0 ? text.more : text.less, {
                    amount: money(Math.abs(diff)),
                    now: formatMoney(current.monthlyPriceMinor, current.currency),
                  })}
          </p>
        ) : null}
        <ul className="mt-4 grid gap-1.5 text-sm sm:grid-cols-2">
          {[...b.baseFeatures.map((t) => ({ text: t, on: true })), ...ai]
            .filter((line) => line.on)
            .map((line) => (
              <li key={line.text} className="flex gap-2">
                <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-primary" />
                {line.text}
              </li>
            ))}
        </ul>
        {tooSmall ? (
          <p className="mt-4 flex gap-2 rounded-xl bg-warning-surface p-3 text-sm text-warning">
            <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
            {fmt(text.tooSmall, { count: staffCount, max: band.maxStaff })}
          </p>
        ) : null}
      </section>
    </div>
  );
}
