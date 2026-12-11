import type { Plan } from '@/server/services/billing';
import { PlanPicker, type PickerPlan } from './plan-picker';

/** Plans on sale with their bands on sale; the company's own plan and band stay listed even when withdrawn. */
function forPicker(plans: Plan[], keep?: { planId: string; bandId: string }): PickerPlan[] {
  return plans
    .filter((plan) => plan.isActive || plan.id === keep?.planId)
    .map((plan) => ({
      ...plan,
      bands: plan.bands.filter((band) => band.isActive || band.id === keep?.bandId),
    }))
    .filter((plan) => plan.bands.length > 0);
}

/** The plan picker (M36) drawn from the server's plan list. Posts `planBand` = `planId:bandId`. */
export function PlanBandSelect({
  plans,
  current,
  staffCount,
}: {
  plans: Plan[];
  current?: { planId: string; bandId: string; monthlyPriceMinor: number; currency: string };
  staffCount?: number;
}) {
  return <PlanPicker plans={forPicker(plans, current)} current={current} staffCount={staffCount} />;
}
