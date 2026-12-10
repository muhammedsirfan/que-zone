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
import { getLabelData, listPresets } from '@/server/services/labels';
import { labelLines } from '@/shared/labels/lines';
import { NativeSelect } from '@/components/app/form';
import { COMMON_LABEL_SIZES, MAX_LABEL_COPIES } from '@/shared/schemas/labels';
import { fmt } from '@/shared/strings/en';
import { getStrings } from '@/server/auth/words';
import { ItemsChoice } from './items-choice';
import { PrintButton } from './print-button';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.tag.print };
}

export default async function LabelPage({ params, searchParams }: PageProps<'/tickets/[id]/label'>) {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  const { id } = await params;
  const query = await searchParams;
  const one = (key: string) => {
    const value = query[key];
    return (Array.isArray(value) ? value[0] : value) ?? '';
  };
  // Only the print choices are passed on, to the labels and to the PDF (spec §17 item 6).
  const choices = new URLSearchParams();
  for (const key of ['presetId', 'size', 'widthMm', 'heightMm', 'items', 'copies']) {
    if (one(key)) choices.set(key, one(key));
  }
  const asked = Object.fromEntries(choices);
  const chosenItems = new Set(asked.items ? asked.items.split(',') : []);

  const [label, presets] = await Promise.all([
    orNotFound(getLabelData(actor, id, asked)).catch((error: unknown) => {
      if (error instanceof ConflictError) return error;
      throw error;
    }),
    listPresets(actor),
  ]);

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
            <form className="flex flex-wrap items-end gap-3" aria-label={STRINGS.labels.choose}>
              <div className="flex flex-col gap-2">
                <Label htmlFor="presetId">{STRINGS.labels.design}</Label>
                <NativeSelect id="presetId" name="presetId" defaultValue={asked.presetId ?? ''}>
                  <option value="">{STRINGS.labels.usual}</option>
                  {presets.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {/\bmm\b/.test(preset.name)
                        ? preset.name
                        : fmt(STRINGS.labels.designOption, {
                            name: preset.name,
                            width: preset.widthMm,
                            height: preset.heightMm,
                          })}
                    </option>
                  ))}
                </NativeSelect>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="size">{STRINGS.labels.size}</Label>
                <NativeSelect id="size" name="size" defaultValue={asked.size ?? ''}>
                  <option value="">{STRINGS.labels.designSize}</option>
                  {COMMON_LABEL_SIZES.map(([width, height]) => (
                    <option key={`${width}x${height}`} value={`${width}x${height}`}>
                      {fmt(STRINGS.labels.sizeMm, { width, height })}
                    </option>
                  ))}
                  <option value="custom">{STRINGS.labels.customSize}</option>
                </NativeSelect>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="widthMm">{STRINGS.labels.customWidth}</Label>
                <Input
                  id="widthMm"
                  name="widthMm"
                  type="number"
                  min={10}
                  max={200}
                  defaultValue={asked.widthMm}
                  className="h-11 w-24"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="heightMm">{STRINGS.labels.customHeight}</Label>
                <Input
                  id="heightMm"
                  name="heightMm"
                  type="number"
                  min={10}
                  max={200}
                  defaultValue={asked.heightMm}
                  className="h-11 w-24"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="copies">{STRINGS.labels.copies}</Label>
                <Input
                  id="copies"
                  name="copies"
                  type="number"
                  min={1}
                  max={MAX_LABEL_COPIES}
                  defaultValue={label.copies}
                  className="h-11 w-24"
                />
              </div>
              {label.itemCount > 1 ? (
                <fieldset className="flex flex-col gap-1">
                  <legend className="text-sm font-medium">{STRINGS.labels.whichItems}</legend>
                  <ItemsChoice count={label.itemCount} chosen={chosenItems} />
                </fieldset>
              ) : null}
              <Button type="submit" variant="outline" className="h-11">
                {STRINGS.labels.update}
              </Button>
            </form>
            <a
              href={`/tickets/${id}/label/pdf?${choices.toString()}`}
              download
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
          Array.from({ length: label.copies }, (_, copy) => (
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
