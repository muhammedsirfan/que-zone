import type { Metadata } from 'next';
import { PageTitle, Panel } from '@/components/app/panel';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { orNotFound } from '@/server/lib/or-not-found';
import { listPresets } from '@/server/services/labels';
import { listServiceTypeSettings, TEMPLATES } from '@/server/services/tenancy';
import { AddServiceType, type TemplateChoice } from './add-service-type';
import { ServiceTypeForm } from './service-type-form';
import { TypeActiveButton } from './type-active-button';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.serviceTypes.title };
}

const templateChoices: TemplateChoice[] = Object.entries(TEMPLATES).flatMap(([template, definition]) =>
  definition.serviceTypes.map((type) => ({
    value: `${template}:${type.key}`,
    name: type.name,
    itemIdentifierLabel: type.itemIdentifierLabel,
  })),
);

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
            {type.isActive ? null : (
              <p className="mb-3 text-sm text-muted-foreground">
                <strong>{STRINGS.serviceTypes.archivedBadge}</strong>{' '}
                <span>{STRINGS.serviceTypes.archivedHint}</span>
              </p>
            )}
            <ServiceTypeForm type={type} presets={presets} />
            <div className="mt-4 border-t pt-4">
              <TypeActiveButton id={type.id} isActive={type.isActive} />
            </div>
          </Panel>
        ))}
        <Panel title={STRINGS.serviceTypes.add}>
          <AddServiceType presets={presets} templates={templateChoices} />
        </Panel>
      </div>
    </>
  );
}
