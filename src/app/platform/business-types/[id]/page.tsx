import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle, Panel } from '@/components/app/panel';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { orNotFound } from '@/server/lib/or-not-found';
import { getBusinessType } from '@/server/services/tenancy';
import { STRINGS } from '@/shared/strings/en';
import { BusinessTypeForm } from '../type-form';
import { CopyFieldsButton, TypeActiveButton, TypeFieldForm } from './type-fields';

export const metadata: Metadata = { title: STRINGS.platform.types.title };

export default async function BusinessTypePage({ params }: PageProps<'/platform/business-types/[id]'>) {
  const { context } = await requirePlatformAdmin();
  const { id } = await params;
  const { type, fields } = await orNotFound(getBusinessType(context, id));
  const text = STRINGS.platform.types;
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <Link
        href="/platform/business-types"
        className="inline-flex min-h-11 items-center gap-2 self-start text-sm text-primary"
      >
        <ArrowLeft aria-hidden className="size-4" />
        {text.back}
      </Link>
      <PageTitle>{type.name}</PageTitle>
      {type.isActive ? null : <p className="-mt-3 text-sm text-muted-foreground">{text.offHint}</p>}
      <Panel>
        <BusinessTypeForm key={JSON.stringify(type)} type={type} />
        <div className="mt-5 border-t pt-4">
          <TypeActiveButton id={type.id} isActive={type.isActive} />
        </div>
      </Panel>
      <Panel title={text.fieldsTitle}>
        <p className="mb-4 text-sm text-muted-foreground">{text.fieldsHint}</p>
        <div className="flex flex-col gap-3">
          {fields.length === 0 ? <p className="text-sm text-muted-foreground">{text.noFields}</p> : null}
          {fields.map((field) => (
            <div key={`${field.id}-${field.position}-${field.isActive}`}>
              {field.isActive ? null : (
                <p className="mb-1 text-xs font-medium text-muted-foreground">{text.fieldOff}</p>
              )}
              <TypeFieldForm businessTypeId={type.id} field={field} />
            </div>
          ))}
          <TypeFieldForm businessTypeId={type.id} />
        </div>
      </Panel>
      <Panel title={text.copyTitle}>
        <p className="mb-4 text-sm text-muted-foreground">{text.copyHint}</p>
        <CopyFieldsButton id={type.id} />
      </Panel>
    </div>
  );
}
