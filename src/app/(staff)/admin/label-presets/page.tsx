import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PageTitle, Panel } from '@/components/app/panel';
import { requireSession } from '@/server/auth/actor';
import { listPresets } from '@/server/services/labels';
import { can } from '@/shared/permissions/can';
import { getStrings } from '@/server/auth/words';
import { PresetForm } from './preset-form';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.presets.title };
}

export default async function LabelPresetsPage() {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  if (!can(actor, 'label_preset.manage')) notFound();
  const presets = await listPresets(actor);
  return (
    <>
      <PageTitle>{STRINGS.presets.title}</PageTitle>
      <div className="flex max-w-2xl flex-col gap-4">
        {presets.map((preset) => (
          <Panel key={preset.id} title={preset.name}>
            <PresetForm preset={preset} />
          </Panel>
        ))}
        <Panel title={STRINGS.presets.add}>
          <PresetForm />
        </Panel>
      </div>
    </>
  );
}
