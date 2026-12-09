import type { Metadata } from 'next';
import { PageTitle, Panel } from '@/components/app/panel';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { orNotFound } from '@/server/lib/or-not-found';
import { listServiceTypeSettings } from '@/server/services/tenancy';
import { listStepLabels } from '@/server/services/workflow';
import { StepsForm } from './steps-form';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.steps.title };
}

export default async function StepsPage() {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  const types = (await orNotFound(listServiceTypeSettings(actor))).filter((type) => type.isActive);
  const labels = await Promise.all(types.map((type) => orNotFound(listStepLabels(actor, type.id))));
  return (
    <>
      <PageTitle>{STRINGS.steps.title}</PageTitle>
      <p className="mb-4 max-w-xl text-muted-foreground">{STRINGS.steps.intro}</p>
      <div className="flex max-w-xl flex-col gap-4">
        {types.map((type, index) => (
          <Panel key={type.id} title={type.name}>
            <StepsForm serviceTypeId={type.id} name={type.name} labels={labels[index]!} />
          </Panel>
        ))}
      </div>
    </>
  );
}
