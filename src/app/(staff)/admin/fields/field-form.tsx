'use client';

import { useState, useTransition } from 'react';
import { CheckboxRow, ErrorText, FormRow, NativeSelect } from '@/components/app/form';
import { useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { CUSTOM_FIELD_TYPES } from '@/shared/domain/enums';
import type { FieldDefinition } from '@/shared/schemas/fields';
import { saveFieldAction, setFieldActiveAction } from './actions';

/** One question: an existing field to change, or (without `field`) a new one for `serviceTypeId`. */
export function FieldForm({
  field,
  serviceTypeId,
}: {
  field?: FieldDefinition;
  serviceTypeId: string | null;
}) {
  const STRINGS = useStrings();
  const text = STRINGS.fields;
  const key = field?.id ?? `new-${serviceTypeId ?? 'all'}`;
  const [type, setType] = useState<FieldDefinition['type']>(field?.type ?? 'text');
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const options = String(data.get('options') ?? '')
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    setDone(undefined);
    start(async () => {
      const result = await saveFieldAction({
        id: field?.id,
        label: String(data.get('label') ?? ''),
        type,
        options,
        isRequired: data.has('isRequired'),
        isPublic: data.has('isPublic'),
        serviceTypeId: serviceTypeId ?? undefined,
      });
      setError(
        result.ok
          ? undefined
          : (Object.values(result.error.fieldErrors ?? {})[0]?.[0] ?? result.error.message),
      );
      if (result.ok) {
        setDone(field ? text.saved : text.added);
        if (!field) form.reset();
      }
    });
  }

  function toggle() {
    if (!field) return;
    start(async () => {
      const result = await setFieldActiveAction(field.id, !field.isActive);
      setError(result.ok ? undefined : result.error.message);
    });
  }

  return (
    <form
      onSubmit={submit}
      aria-label={field?.label ?? text.add}
      className="flex flex-col gap-3 rounded-lg border p-3"
    >
      {field?.fromBusinessType ? (
        <p className="self-start rounded bg-muted px-2 py-0.5 text-xs font-medium text-foreground">
          {text.fromType}
        </p>
      ) : null}
      <FormRow id={`${key}-label`} label={text.label} required>
        <Input
          id={`${key}-label`}
          name="label"
          required
          maxLength={60}
          defaultValue={field?.label}
          className="h-11"
        />
      </FormRow>
      <FormRow id={`${key}-type`} label={text.type}>
        <NativeSelect
          id={`${key}-type`}
          value={type}
          disabled={!!field}
          onChange={(e) => setType(e.target.value as FieldDefinition['type'])}
        >
          {CUSTOM_FIELD_TYPES.map((value) => (
            <option key={value} value={value}>
              {text.types[value]}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
      {type === 'select' ? (
        <FormRow id={`${key}-options`} label={text.options} required>
          <Textarea id={`${key}-options`} name="options" required defaultValue={field?.options.join('\n')} />
        </FormRow>
      ) : null}
      <CheckboxRow name="isRequired" label={text.required} defaultChecked={field?.isRequired} />
      <CheckboxRow name="isPublic" label={text.public} defaultChecked={field?.isPublic} />
      <ErrorText message={error} />
      {done ? (
        <p role="status" className="text-sm">
          {done}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="h-11" disabled={pending}>
          {field ? text.save : text.add}
        </Button>
        {field ? (
          <Button type="button" variant="outline" className="h-11" disabled={pending} onClick={toggle}>
            {field.isActive ? text.archive : text.restore}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
