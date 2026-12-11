import { Plus } from 'lucide-react';
import type { Metadata } from 'next';
import { ActionForm } from '@/components/app/action-form';
import { CheckboxRow, FormRow } from '@/components/app/form';
import { PageHeader } from '@/components/app/page-header';
import { Panel } from '@/components/app/panel';
import { PricingCards } from '@/components/app/pricing-cards';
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
      <PageHeader title={text.title} description={text.hint} />
      <section className="mb-10">
        <h2 className="mb-1 text-xl font-bold tracking-tight">{text.previewTitle}</h2>
        <p className="mb-5 text-sm text-muted-foreground">{text.previewHint}</p>
        <PricingCards
          plans={plans
            .filter((plan) => plan.isActive)
            .map((plan) => ({ ...plan, bands: plan.bands.filter((band) => band.isActive) }))}
        />
      </section>
      <h2 className="mb-4 text-xl font-bold tracking-tight">{text.editTitle}</h2>
      <div className="flex flex-col gap-6">
        {plans.map((plan) => (
          <Panel
            key={plan.id}
            title={plan.name}
            actions={
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${plan.isActive ? 'bg-success-surface text-success' : 'bg-muted text-muted-foreground'}`}
              >
                {plan.isActive ? text.onSale : text.offSale}
              </span>
            }
          >
            <div className="flex flex-col gap-6">
              <ActionForm
                action={savePlanAction.bind(null, plan.id)}
                submit={STRINGS.common.save}
                label={plan.name}
                className="group/plan flex flex-col gap-4"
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
                  {/* A field for a feature that is switched off is hidden; its value is still sent. */}
                  <div className="group-has-[input[name=chat]:not(:checked)]/plan:hidden">
                    <FormRow id={`${plan.id}-includedChats`} label={text.includedChats}>
                      <Input
                        id={`${plan.id}-includedChats`}
                        name="includedChats"
                        type="number"
                        min={0}
                        defaultValue={plan.includedChats}
                      />
                    </FormRow>
                  </div>
                  <div className="group-has-[input[name=voice]:not(:checked)]/plan:hidden">
                    <FormRow id={`${plan.id}-includedVoiceMinutes`} label={text.includedMinutes}>
                      <Input
                        id={`${plan.id}-includedVoiceMinutes`}
                        name="includedVoiceMinutes"
                        type="number"
                        min={0}
                        defaultValue={plan.includedVoiceMinutes}
                      />
                    </FormRow>
                  </div>
                  <div className="group-has-[input[name=chat]:not(:checked)]/plan:hidden">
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
                </div>
                <p className="text-xs text-muted-foreground group-has-[input[name=voice]:not(:checked)]/plan:hidden">
                  {text.extraHint}
                </p>
                <div className="flex flex-wrap gap-x-6">
                  <CheckboxRow name="chat" label={text.chat} defaultChecked={plan.features.chat} />
                  <CheckboxRow name="voice" label={text.voice} defaultChecked={plan.features.voice} />
                  <CheckboxRow name="phone" label={text.phone} defaultChecked={plan.features.phone} />
                  <CheckboxRow
                    name="reportsExport"
                    label={text.reportsExport}
                    defaultChecked={plan.features.reportsExport}
                  />
                  <CheckboxRow name="isActive" label={text.onSale} defaultChecked={plan.isActive} />
                </div>
              </ActionForm>
              <div className="border-t pt-6">
                <h3 className="mb-3 text-sm font-semibold">{text.bands}</h3>
                <div className="flex flex-col gap-3">
                  {plan.bands.map((band) => (
                    <BandForm key={`${band.id}-${band.monthlyPriceMinor}`} planId={plan.id} band={band} />
                  ))}
                  <details className="group/add">
                    <summary className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm font-medium text-primary">
                      <Plus aria-hidden className="size-4" />
                      {text.addBand}
                    </summary>
                    <div className="mt-2">
                      <BandForm planId={plan.id} />
                    </div>
                  </details>
                </div>
              </div>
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
      className="flex flex-wrap items-end gap-x-4 gap-y-3 rounded-xl border bg-muted/30 p-3 [&>div:last-child]:ml-auto"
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
