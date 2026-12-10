import { ChevronRight, Shapes } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { PageTitle, Panel } from '@/components/app/panel';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { listBusinessTypes } from '@/server/services/tenancy';
import { fmt, STRINGS } from '@/shared/strings/en';
import { BusinessTypeForm } from './type-form';

export const metadata: Metadata = { title: STRINGS.platform.types.title };

export default async function BusinessTypesPage() {
  const { context } = await requirePlatformAdmin();
  const types = await listBusinessTypes(context);
  const text = STRINGS.platform.types;
  return (
    <>
      <PageTitle>{text.title}</PageTitle>
      <p className="-mt-3 mb-5 max-w-2xl text-sm text-muted-foreground">{text.subtitle}</p>
      <ul className="mb-8 grid gap-4 sm:grid-cols-2">
        {types.map((type) => (
          <li key={type.id}>
            <Link
              href={`/platform/business-types/${type.id}`}
              className="group flex h-full items-start gap-4 rounded-xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md"
            >
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Shapes aria-hidden className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">
                  {type.name}
                  {type.isActive ? null : (
                    <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
                      {text.off}
                    </span>
                  )}
                </span>
                <span className="mt-1 block text-sm text-muted-foreground">{type.description}</span>
                <span className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  <span>
                    <span className="block text-muted-foreground">{text.fields}</span>
                    {type.fieldCount}
                  </span>
                  <span>
                    <span className="block text-muted-foreground">{text.companies}</span>
                    {type.companyCount}
                  </span>
                  <span>
                    <span className="block text-muted-foreground">{text.labelSize}</span>
                    {fmt(STRINGS.labels.sizeMm, { width: type.labelWidthMm, height: type.labelHeightMm })}
                  </span>
                </span>
              </span>
              <ChevronRight
                aria-hidden
                className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5"
              />
            </Link>
          </li>
        ))}
      </ul>
      <Panel title={text.add}>
        <BusinessTypeForm />
      </Panel>
    </>
  );
}
