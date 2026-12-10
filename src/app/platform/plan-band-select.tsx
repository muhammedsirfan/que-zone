import { FormRow, NativeSelect } from '@/components/app/form';
import type { Plan } from '@/server/services/billing';
import { formatMoney } from '@/shared/domain/money';
import { fmt, STRINGS } from '@/shared/strings/en';

/** One select of every plan's active bands; the value is `planId:bandId`. */
export function PlanBandSelect({ id, plans, value }: { id: string; plans: Plan[]; value?: string }) {
  const text = STRINGS.platform;
  return (
    <FormRow id={id} label={text.planChoice}>
      <NativeSelect id={id} name="planBand" defaultValue={value}>
        {plans
          .filter((plan) => plan.isActive)
          .flatMap((plan) =>
            plan.bands
              .filter((band) => band.isActive)
              .map((band) => (
                <option key={band.id} value={`${plan.id}:${band.id}`}>
                  {fmt(text.bandOption, {
                    plan: plan.name,
                    min: band.minStaff,
                    max: band.maxStaff,
                    price: formatMoney(band.monthlyPriceMinor, band.currency),
                  })}
                </option>
              )),
          )}
      </NativeSelect>
    </FormRow>
  );
}
