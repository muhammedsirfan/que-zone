import type { Metadata } from 'next';
import { PageTitle, Panel } from '@/components/app/panel';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { listPresets } from '@/server/services/labels';
import { listServiceTypeSettings } from '@/server/services/tenancy';
import { getStrings } from '@/server/auth/words';
import { ServiceTypeForm } from './service-type-form';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.serviceTypes.title };
}

export default async function ServiceTypesPage() {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  const types = await orNotFound(listServiceTypeSettings(actor));
  const presets = await listPresets(actor);
  return (
    <>
      <PageTitle>{STRINGS.serviceTypes.title}</PageTitle>
      <div className="flex max-w-xl flex-col gap-4">
        {types.map((type) => (
          <Panel key={type.id} title={type.name}>
            <ServiceTypeForm type={type} presets={presets} />
          </Panel>
        ))}
      </div>
    </>
  );
}
