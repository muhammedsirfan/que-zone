'use client';

import { useId, useMemo, useState, useTransition } from 'react';
import { CheckboxRow, ErrorText, FormRow, NativeSelect } from '@/components/app/form';
import { LabelView } from '@/components/app/label-view';
import { useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LABEL_FIELDS, type LabelField } from '@/shared/domain/enums';
import { labelLines } from '@/shared/labels/lines';
import { qrSvg } from '@/shared/labels/qr';
import { isReadableOnWhite } from '@/shared/domain/colour';
import {
  DEFAULT_LABEL_LAYOUT,
  LABEL_ALIGNS,
  LABEL_BORDERS,
  LabelLayoutSchema,
  MIN_READABLE_QR_MM,
  QR_POSITIONS,
  type LabelLayout,
} from '@/shared/schemas/labels';
import { savePresetAction } from './actions';

export interface PresetValues {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  qrSizeMm: number;
  fields: LabelField[];
  layout: LabelLayout;
}

export interface DesignerSample {
  /** A sample address as long as a real one; the preview draws its QR. */
  qrUrl: string;
  logoUrl: string | null;
  values: Record<LabelField, string | null>;
}

const FONT_SCALES = [
  ['small', 0.8],
  ['normal', 1],
  ['large', 1.25],
] as const;

const positive = (value: string) => {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 && number <= 500 ? number : null;
};

/** Edits one label, or adds one when `preset` is not given, with a live preview beside the form. */
export function PresetForm({ preset, sample }: { preset?: PresetValues; sample: DesignerSample }) {
  const STRINGS = useStrings();
  const text = STRINGS.presets;
  const prefix = useId();
  const start = preset?.layout ?? DEFAULT_LABEL_LAYOUT;
  const [name, setName] = useState(preset?.name ?? '');
  const [size, setSize] = useState({
    widthMm: String(preset?.widthMm ?? ''),
    heightMm: String(preset?.heightMm ?? ''),
    qrSizeMm: String(preset?.qrSizeMm ?? ''),
  });
  const [fields, setFields] = useState<LabelField[]>(preset?.fields ?? ['ticket_number', 'item_index']);
  const [layout, setLayout] = useState({
    ...start,
    marginMm: String(start.marginMm),
    bleedMm: String(start.bleedMm),
  });
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();

  const parsedLayout = LabelLayoutSchema.safeParse(layout);
  const width = positive(size.widthMm);
  const height = positive(size.heightMm);
  const qr = positive(size.qrSizeMm);
  const previewable = width && height && qr && qr <= Math.min(width, height) && parsedLayout.success;
  const qrLogo = parsedLayout.success && parsedLayout.data.qrLogo;
  const qrColor = parsedLayout.success ? parsedLayout.data.qrColor : '#000000';
  const previewQr = useMemo(
    () => qrSvg(sample.qrUrl, { color: qrColor, logo: qrLogo }, qrLogo ? sample.logoUrl : null),
    [sample.qrUrl, sample.logoUrl, qrColor, qrLogo],
  );

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const input = { id: preset?.id, name, ...size, fields, layout };
    startTransition(async () => {
      const result = await savePresetAction(input);
      if (!result.ok) {
        const reasons = Object.values(result.error.fieldErrors ?? {}).flat();
        if (reasons.includes('qr_too_big')) return setError(text.qrTooBig);
        if (reasons.includes('qr_too_light')) return setError(text.qrTooLight);
        return setError(result.error.message);
      }
      setError(undefined);
      setSaved(true);
      if (!preset) {
        setName('');
        setSize({ widthMm: '', heightMm: '', qrSizeMm: '' });
      }
    });
  }

  const sizeInput = (key: keyof typeof size, label: string) => (
    <FormRow id={`${prefix}-${key}`} label={label}>
      <Input
        id={`${prefix}-${key}`}
        name={key}
        type="number"
        inputMode="decimal"
        min={1}
        max={500}
        step="any"
        required
        className="h-11"
        value={size[key]}
        onChange={(e) => setSize({ ...size, [key]: e.target.value })}
      />
    </FormRow>
  );

  const select = <K extends 'qrPosition' | 'border' | 'align'>(
    key: K,
    label: string,
    options: readonly LabelLayout[K][],
    names: Record<LabelLayout[K], string>,
  ) => (
    <FormRow id={`${prefix}-${key}`} label={label}>
      <NativeSelect
        id={`${prefix}-${key}`}
        value={layout[key]}
        onChange={(e) => setLayout({ ...layout, [key]: e.target.value })}
      >
        {options.map((option) => (
          <option key={option} value={option}>
            {names[option]}
          </option>
        ))}
      </NativeSelect>
    </FormRow>
  );

  const mmInput = (key: 'marginMm' | 'bleedMm', label: string, max: number) => (
    <FormRow id={`${prefix}-${key}`} label={label}>
      <Input
        id={`${prefix}-${key}`}
        type="number"
        inputMode="decimal"
        min={0}
        max={max}
        step="0.5"
        className="h-11"
        value={layout[key]}
        onChange={(e) => setLayout({ ...layout, [key]: e.target.value })}
      />
    </FormRow>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_auto]">
      <form onSubmit={submit} aria-label={preset?.name ?? text.add} className="flex flex-col gap-4">
        <FormRow id={`${prefix}-name`} label={text.name}>
          <Input
            id={`${prefix}-name`}
            name="name"
            required
            maxLength={60}
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-11"
          />
        </FormRow>
        <div className="grid gap-3 sm:grid-cols-3">
          {sizeInput('widthMm', text.width)}
          {sizeInput('heightMm', text.height)}
          {sizeInput('qrSizeMm', text.qr)}
        </div>
        {qr && qr < MIN_READABLE_QR_MM ? <p className="text-sm">{text.smallQr}</p> : null}

        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-sm font-medium">{text.layout}</legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {select('qrPosition', text.qrPosition, QR_POSITIONS, text.qrPositions)}
            {select('border', text.border, LABEL_BORDERS, text.borders)}
            {select('align', text.align, LABEL_ALIGNS, text.aligns)}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {mmInput('marginMm', text.margin, 10)}
            {mmInput('bleedMm', text.bleed, 5)}
            <FormRow id={`${prefix}-fontScale`} label={text.fontScale}>
              <NativeSelect
                id={`${prefix}-fontScale`}
                value={String(layout.fontScale)}
                onChange={(e) => setLayout({ ...layout, fontScale: Number(e.target.value) })}
              >
                {FONT_SCALES.map(([key, value]) => (
                  <option key={key} value={value}>
                    {text.fontScales[key]}
                  </option>
                ))}
              </NativeSelect>
            </FormRow>
          </div>
          <p className="text-sm text-muted-foreground">{text.bleedHint}</p>
          <CheckboxRow
            label={text.showLogo}
            checked={layout.showLogo}
            onChange={(e) => setLayout({ ...layout, showLogo: e.target.checked })}
          />
          {layout.showLogo && !sample.logoUrl ? (
            <p className="text-sm text-muted-foreground">{text.noLogo}</p>
          ) : null}
          <div className="grid gap-3 sm:grid-cols-2">
            <FormRow id={`${prefix}-qrColor`} label={text.qrColor}>
              <input
                id={`${prefix}-qrColor`}
                type="color"
                value={layout.qrColor}
                onChange={(e) => setLayout({ ...layout, qrColor: e.target.value })}
                className="h-11 w-24 cursor-pointer rounded-md border bg-background p-1"
              />
            </FormRow>
            <CheckboxRow
              label={text.qrLogo}
              checked={layout.qrLogo}
              onChange={(e) => setLayout({ ...layout, qrLogo: e.target.checked })}
            />
          </div>
          {isReadableOnWhite(layout.qrColor) ? null : (
            <p role="alert" className="text-sm text-destructive">
              {text.qrTooLight}
            </p>
          )}
          <p className="text-sm text-muted-foreground">{text.qrLogoHint}</p>
        </fieldset>

        <fieldset>
          <legend className="mb-1 text-sm font-medium">{text.fields}</legend>
          <div className="grid sm:grid-cols-2">
            {LABEL_FIELDS.map((field) => (
              <CheckboxRow
                key={field}
                name="fields"
                value={field}
                label={STRINGS.labelFields[field]}
                checked={fields.includes(field)}
                onChange={(e) =>
                  setFields(LABEL_FIELDS.filter((f) => (f === field ? e.target.checked : fields.includes(f))))
                }
              />
            ))}
          </div>
        </fieldset>
        <ErrorText message={error} />
        {saved ? (
          <p role="status" className="text-sm">
            {text.saved}
          </p>
        ) : null}
        <Button type="submit" className="h-11 self-start" disabled={pending}>
          {pending ? STRINGS.common.saving : STRINGS.common.save}
        </Button>
      </form>

      <section
        aria-label={text.preview}
        className="flex min-w-0 flex-col gap-2 lg:sticky lg:top-6 lg:self-start"
      >
        <h3 className="text-sm font-medium">{text.preview}</h3>
        <div className="max-w-full overflow-auto rounded-xl bg-muted p-4">
          {previewable ? (
            <LabelView
              size={{ widthMm: width, heightMm: height, qrSizeMm: qr }}
              layout={parsedLayout.data}
              qrSvg={previewQr}
              lines={labelLines(fields, sample.values)}
              logo={parsedLayout.data.showLogo ? sample.logoUrl : null}
            />
          ) : null}
        </div>
        <p className="max-w-xs text-xs text-muted-foreground">{text.previewHint}</p>
      </section>
    </div>
  );
}
