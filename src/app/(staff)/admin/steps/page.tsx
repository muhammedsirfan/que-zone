import type { Metadata } from 'next';
import { PageHeader } from '@/components/app/page-header';
import { Panel } from '@/components/app/panel';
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
      <PageHeader title={STRINGS.steps.title} description={STRINGS.steps.intro} />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        {types.map((type, index) => (
          <Panel key={type.id} title={type.name}>
            <StepsForm serviceTypeId={type.id} name={type.name} labels={labels[index]!} />
          </Panel>
        ))}
      </div>
    </>
  );
}
