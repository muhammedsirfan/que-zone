import type { Metadata } from 'next';
import { ActionForm } from '@/components/app/action-form';
import { CheckboxRow, FormRow } from '@/components/app/form';
import { PageTitle, Panel } from '@/components/app/panel';
import { Input } from '@/components/ui/input';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { listPlans, type PlanBand } from '@/server/services/billing';
import { fmt, STRINGS } from '@/shared/strings/en';
import { saveBandAction, savePlanAction } from '../billing-actions';

export const metadata: Metadata = { title: STRINGS.platform.plans.title };

export default async function PlansPage() {
  await requirePlatformAdmin();
  const plans = await listPlans();
  const text = STRINGS.platform.plans;
  return (
    <>
      <PageTitle>{text.title}</PageTitle>
      <p className="-mt-3 mb-5 max-w-2xl text-sm text-muted-foreground">{text.hint}</p>
      <div className="flex flex-col gap-5">
        {plans.map((plan) => (
          <Panel key={plan.id} title={plan.name}>
            <ActionForm
              action={savePlanAction.bind(null, plan.id)}
              submit={STRINGS.common.save}
              label={plan.name}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <FormRow id={`${plan.id}-name`} label={text.name}>
                  <Input id={`${plan.id}-name`} name="name" defaultValue={plan.name} />
                </FormRow>
                <FormRow id={`${plan.id}-description`} label={text.description}>
                  <Input id={`${plan.id}-description`} name="description" defaultValue={plan.description} />
                </FormRow>
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <FormRow id={`${plan.id}-includedChats`} label={text.includedChats}>
                  <Input
                    id={`${plan.id}-includedChats`}
                    name="includedChats"
                    type="number"
                    min={0}
                    defaultValue={plan.includedChats}
                  />
                </FormRow>
                <FormRow id={`${plan.id}-includedVoiceMinutes`} label={text.includedMinutes}>
                  <Input
                    id={`${plan.id}-includedVoiceMinutes`}
                    name="includedVoiceMinutes"
                    type="number"
                    min={0}
                    defaultValue={plan.includedVoiceMinutes}
                  />
                </FormRow>
                <FormRow id={`${plan.id}-chatPrice`} label={text.chatPrice}>
                  <Input
                    id={`${plan.id}-chatPrice`}
                    name="chatPrice"
                    type="number"
                    step="0.01"
                    min={0}
                    defaultValue={plan.chatPriceMinor / 100}
                  />
                </FormRow>
              </div>
              <p className="text-xs text-muted-foreground">{text.extraHint}</p>
              <div className="flex flex-wrap gap-x-6">
                <CheckboxRow name="chat" label={text.chat} defaultChecked={plan.features.chat} />
                <CheckboxRow name="voice" label={text.voice} defaultChecked={plan.features.voice} />
                <CheckboxRow
                  name="reportsExport"
                  label={text.reportsExport}
                  defaultChecked={plan.features.reportsExport}
                />
                <CheckboxRow name="isActive" label={text.onSale} defaultChecked={plan.isActive} />
              </div>
            </ActionForm>
            <h3 className="mt-6 mb-3 text-sm font-medium">{text.bands}</h3>
            <div className="flex flex-col gap-3">
              {plan.bands.map((band) => (
                <BandForm key={`${band.id}-${band.monthlyPriceMinor}`} planId={plan.id} band={band} />
              ))}
              <BandForm planId={plan.id} />
            </div>
          </Panel>
        ))}
      </div>
    </>
  );
}

function BandForm({ planId, band }: { planId: string; band?: PlanBand }) {
  const text = STRINGS.platform.plans;
  const id = band?.id ?? `${planId}-new`;
  return (
    <ActionForm
      action={saveBandAction.bind(null, planId, band?.id ?? null)}
      submit={band ? text.saveBand : text.addBand}
      variant={band ? 'outline' : 'default'}
      className="flex flex-wrap items-end gap-3 rounded-lg border p-3"
    >
      <FormRow id={`${id}-min`} label={text.minStaff}>
        <Input
          id={`${id}-min`}
          name="minStaff"
          type="number"
          min={1}
          defaultValue={band?.minStaff}
          className="w-24"
        />
      </FormRow>
      <FormRow id={`${id}-max`} label={text.maxStaff}>
        <Input
          id={`${id}-max`}
          name="maxStaff"
          type="number"
          min={1}
          defaultValue={band?.maxStaff}
          className="w-24"
        />
      </FormRow>
      <FormRow id={`${id}-price`} label={fmt(text.price, { currency: band?.currency ?? 'AED' })}>
        <Input
          id={`${id}-price`}
          name="monthlyPrice"
          type="number"
          step="0.01"
          min={0}
          defaultValue={band ? band.monthlyPriceMinor / 100 : undefined}
          className="w-32"
        />
      </FormRow>
      <CheckboxRow name="isActive" label={text.onSale} defaultChecked={band?.isActive ?? true} />
    </ActionForm>
  );
}
