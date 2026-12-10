import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Badge } from '@/components/ui/badge';
import { PageHeader } from '@/components/app/page-header';
import { Panel } from '@/components/app/panel';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { getDesignerSample, listPresets } from '@/server/services/labels';
import { listServiceTypeSettings } from '@/server/services/tenancy';
import { can } from '@/shared/permissions/can';
import { fmt } from '@/shared/strings/en';
import { MakeDefault } from './make-default';
import { PresetForm } from './preset-form';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.presets.title };
}

/** The label designer (spec §8 Admin): every label with a live preview, and which one is the default. */
export default async function LabelPresetsPage() {
  const STRINGS = await getStrings();
  const text = STRINGS.presets;
  const { actor } = await requireSession();
  if (!can(actor, 'label_preset.manage')) notFound();
  const [presets, sample, types] = await Promise.all([
    listPresets(actor),
    getDesignerSample(actor),
    can(actor, 'service_type.manage') ? listServiceTypeSettings(actor) : [],
  ]);
  return (
    <>
      <PageHeader title={text.title} description={text.intro} />
      <div className="flex flex-col gap-5">
        {presets.map((preset) => {
          const usedBy = types.filter((type) => type.labelPresetId === preset.id).map((type) => type.name);
          return (
            <Panel key={preset.id} title={preset.name}>
              <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
                {preset.isDefault ? (
                  <Badge variant="secondary">{text.isDefault}</Badge>
                ) : (
                  <MakeDefault id={preset.id} />
                )}
                {usedBy.length ? (
                  <span className="text-muted-foreground">
                    {fmt(text.usedBy, { types: usedBy.join(', ') })}
                  </span>
                ) : null}
              </div>
              <PresetForm preset={preset} sample={sample} />
            </Panel>
          );
        })}
        <Panel title={text.add}>
          <PresetForm sample={sample} />
        </Panel>
        <p className="text-sm text-muted-foreground">{text.defaultHint}</p>
      </div>
    </>
  );
}
