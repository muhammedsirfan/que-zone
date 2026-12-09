'use client';

import { useId, useState, useTransition } from 'react';
import { CheckboxRow, ErrorText, FormRow } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LABEL_FIELDS, type LabelField } from '@/shared/domain/enums';
import { MIN_READABLE_QR_MM } from '@/shared/schemas/labels';
import { useStrings } from '@/components/app/vocabulary';
import { savePresetAction } from './actions';

export interface PresetValues {
  id: string;
  name: string;
  widthMm: number;
  heightMm: number;
  qrSizeMm: number;
  fields: LabelField[];
}

/** Edits one label size, or adds one when `preset` is not given. */
export function PresetForm({ preset }: { preset?: PresetValues }) {
  const STRINGS = useStrings();
  const text = STRINGS.presets;
  const prefix = useId();
  const [qr, setQr] = useState(String(preset?.qrSizeMm ?? ''));
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const input = { ...Object.fromEntries(data), fields: data.getAll('fields'), id: preset?.id };
    setSaved(false);
    start(async () => {
      const result = await savePresetAction(input);
      if (!result.ok) {
        const tooBig = result.error.fieldErrors?.qrSizeMm?.includes('qr_too_big');
        return setError(tooBig ? text.qrTooBig : result.error.message);
      }
      setError(undefined);
      setSaved(true);
      if (!preset) {
        form.reset();
        setQr('');
      }
    });
  }

  const size = (name: 'widthMm' | 'heightMm' | 'qrSizeMm', label: string) => (
    <FormRow id={`${prefix}-${name}`} label={label}>
      <Input
        id={`${prefix}-${name}`}
        name={name}
        type="number"
        inputMode="decimal"
        min={1}
        max={500}
        step="any"
        required
        className="h-11"
        defaultValue={preset?.[name]}
        onChange={name === 'qrSizeMm' ? (e) => setQr(e.target.value) : undefined}
      />
    </FormRow>
  );

  return (
    <form onSubmit={submit} aria-label={preset?.name ?? text.add} className="flex flex-col gap-4">
      <FormRow id={`${prefix}-name`} label={text.name}>
        <Input
          id={`${prefix}-name`}
          name="name"
          required
          maxLength={60}
          defaultValue={preset?.name}
          className="h-11"
        />
      </FormRow>
      <div className="grid gap-3 sm:grid-cols-3">
        {size('widthMm', text.width)}
        {size('heightMm', text.height)}
        {size('qrSizeMm', text.qr)}
      </div>
      {qr && Number(qr) < MIN_READABLE_QR_MM ? <p className="text-sm">{text.smallQr}</p> : null}
      <fieldset>
        <legend className="mb-1 text-sm font-medium">{text.fields}</legend>
        <div className="grid sm:grid-cols-2">
          {LABEL_FIELDS.map((field) => (
            <CheckboxRow
              key={field}
              name="fields"
              value={field}
              label={STRINGS.labelFields[field]}
              defaultChecked={preset ? preset.fields.includes(field) : field === 'ticket_number'}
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
  );
}
