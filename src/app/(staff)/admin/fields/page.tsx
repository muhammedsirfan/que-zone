import type { Metadata } from 'next';
import { PageHeader } from '@/components/app/page-header';
import { Panel } from '@/components/app/panel';
import { requireSession } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { orNotFound } from '@/server/lib/or-not-found';
import { listAllFields } from '@/server/services/fields';
import { listServiceTypeSettings } from '@/server/services/tenancy';
import { FieldForm } from './field-form';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.fields.title };
}

export default async function FieldsPage() {
  const STRINGS = await getStrings();
  const text = STRINGS.fields;
  const { actor } = await requireSession();
  const fields = await orNotFound(listAllFields(actor));
  const types = (await orNotFound(listServiceTypeSettings(actor))).filter((type) => type.isActive);
  const groups = [
    { id: null, title: text.everyType },
    ...types.map((type) => ({ id: type.id, title: type.name })),
  ];
  return (
    <>
      <PageHeader title={text.title} description={text.intro} />
      <div className="grid items-start gap-5 xl:grid-cols-2">
        {groups.map((group) => {
          const mine = fields.filter((field) => field.serviceTypeId === group.id);
          const on = mine.filter((field) => field.isActive);
          const off = mine.filter((field) => !field.isActive);
          return (
            <Panel key={group.id ?? 'all'} title={group.title}>
              <div className="flex flex-col gap-3">
                {on.length === 0 ? <p className="text-sm text-muted-foreground">{text.none}</p> : null}
                {on.map((field) => (
                  <FieldForm key={field.id} field={field} serviceTypeId={group.id} />
                ))}
                <FieldForm serviceTypeId={group.id} />
                {off.length > 0 ? (
                  <>
                    <h3 className="mt-2 text-sm font-semibold">{text.archived}</h3>
                    {off.map((field) => (
                      <FieldForm key={field.id} field={field} serviceTypeId={group.id} />
                    ))}
                  </>
                ) : null}
              </div>
            </Panel>
          );
        })}
      </div>
    </>
  );
}
