import type { Metadata } from 'next';
import { ArrowLeft, FileDown } from 'lucide-react';
import Link from 'next/link';
import { PageTitle, Panel } from '@/components/app/panel';
import { LabelPageSize, LabelView } from '@/components/app/label-view';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { requireSession } from '@/server/auth/actor';
import { ConflictError } from '@/server/lib/errors';
import { orNotFound } from '@/server/lib/or-not-found';
import { getLabelData } from '@/server/services/labels';
import { labelLines } from '@/shared/labels/lines';
import { MAX_LABEL_COPIES } from '@/shared/schemas/labels';
import { fmt } from '@/shared/strings/en';
import { getStrings } from '@/server/auth/words';
import { PrintButton } from './print-button';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.tag.print };
}

export default async function LabelPage({ params, searchParams }: PageProps<'/tickets/[id]/label'>) {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  const { id } = await params;
  const asked = Number((await searchParams).copies);
  const copies = Number.isInteger(asked) ? Math.min(Math.max(asked, 1), MAX_LABEL_COPIES) : 1;

  const label = await orNotFound(getLabelData(actor, id)).catch((error: unknown) => {
    if (error instanceof ConflictError) return error;
    throw error;
  });

  const back = (
    <Link
      href={`/tickets/${id}`}
      className="no-print inline-flex min-h-11 items-center gap-2 text-sm text-primary"
    >
      <ArrowLeft aria-hidden className="size-4" />
      {STRINGS.labels.back}
    </Link>
  );
  if (label instanceof ConflictError) {
    return (
      <>
        {back}
        <Panel>
          <p role="alert">{label.message}</p>
        </Panel>
      </>
    );
  }

  return (
    <>
      {back}
      <div className="no-print">
        <PageTitle>{fmt(STRINGS.labels.title, { number: label.ticketNumber })}</PageTitle>
        <Panel className="mb-4">
          <div className="flex flex-wrap items-end gap-3">
            <form className="flex items-end gap-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="copies">{STRINGS.labels.copies}</Label>
                <Input
                  id="copies"
                  name="copies"
                  type="number"
                  min={1}
                  max={MAX_LABEL_COPIES}
                  defaultValue={copies}
                  className="h-11 w-24"
                />
              </div>
              <Button type="submit" variant="outline" className="h-11">
                {STRINGS.labels.update}
              </Button>
            </form>
            <a
              href={`/tickets/${id}/label/pdf?copies=${copies}`}
              target="_blank"
              rel="noopener"
              className={buttonVariants({ className: 'h-11 gap-2' })}
            >
              <FileDown aria-hidden className="size-4" />
              {STRINGS.labels.pdf}
            </a>
            <PrintButton />
          </div>
          <p className="mt-3 text-sm text-muted-foreground">{STRINGS.labels.quickHint}</p>
          <p className="mt-1 text-sm text-muted-foreground">{STRINGS.labels.hint}</p>
        </Panel>
      </div>
      <LabelPageSize size={label.preset} layout={label.preset.layout} />
      <div className="flex flex-col items-start gap-3 overflow-x-auto p-px print:gap-0 print:overflow-visible print:p-0">
        {label.labels.flatMap((data, item) =>
          Array.from({ length: copies }, (_, copy) => (
            <div key={`${item}-${copy}`} className="label-copy">
              <LabelView
                size={label.preset}
                layout={label.preset.layout}
                qrSvg={data.qrSvg}
                lines={labelLines(label.preset.fields, data.values)}
                logo={label.logoUrl}
              />
            </div>
          )),
        )}
      </div>
    </>
  );
}
