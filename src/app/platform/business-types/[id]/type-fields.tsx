'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import { useState, useTransition } from 'react';
import { CheckboxRow, ErrorText, FormRow, NativeSelect } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { CUSTOM_FIELD_TYPES } from '@/shared/domain/enums';
import type { BusinessTypeField } from '@/shared/schemas/business-types';
import { fmt, STRINGS } from '@/shared/strings/en';
import {
  copyFieldsAction,
  moveBusinessTypeFieldAction,
  saveBusinessTypeFieldAction,
  setBusinessTypeActiveAction,
  setBusinessTypeFieldActiveAction,
} from '../actions';

const text = STRINGS.platform.types;
const typeNames = STRINGS.fields.types;

const lines = (value: FormDataEntryValue | null) =>
  String(value ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

/** One field of a business type: change it, or (without `field`) add one. */
export function TypeFieldForm({
  businessTypeId,
  field,
}: {
  businessTypeId: string;
  field?: BusinessTypeField;
}) {
  const [type, setType] = useState<BusinessTypeField['type']>(field?.type ?? 'text');
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const prefix = field ? `field-${field.id}` : 'new-field';

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    start(async () => {
      const result = await saveBusinessTypeFieldAction({
        id: field?.id,
        businessTypeId,
        label: String(data.get('label') ?? ''),
        type,
        options: lines(data.get('options')),
        isRequired: data.has('isRequired'),
        isPublic: data.has('isPublic'),
      });
      setError(
        result.ok
          ? undefined
          : (Object.values(result.error.fieldErrors ?? {})[0]?.[0] ?? result.error.message),
      );
      if (result.ok && !field) form.reset();
    });
  }

  function act(run: () => Promise<{ ok: boolean }>) {
    start(async () => {
      await run();
    });
  }

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label={field ? field.label : text.addField}
      className="flex flex-col gap-3 rounded-lg border p-4"
    >
      <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
        <FormRow id={`${prefix}-label`} label={text.fieldLabel}>
          <Input id={`${prefix}-label`} name="label" defaultValue={field?.label} />
        </FormRow>
        <FormRow id={`${prefix}-type`} label={text.fieldType}>
          <NativeSelect
            id={`${prefix}-type`}
            value={type}
            disabled={!!field}
            onChange={(e) => setType(e.target.value as BusinessTypeField['type'])}
          >
            {CUSTOM_FIELD_TYPES.map((key) => (
              <option key={key} value={key}>
                {typeNames[key]}
              </option>
            ))}
          </NativeSelect>
        </FormRow>
      </div>
      {type === 'select' ? (
        <FormRow id={`${prefix}-options`} label={text.options}>
          <Textarea
            id={`${prefix}-options`}
            name="options"
            defaultValue={field?.options.join('\n')}
            rows={3}
          />
        </FormRow>
      ) : null}
      <div className="flex flex-wrap gap-x-6">
        <CheckboxRow name="isRequired" label={text.required} defaultChecked={field?.isRequired} />
        <CheckboxRow name="isPublic" label={text.public} defaultChecked={field?.isPublic} />
      </div>
      <ErrorText message={error} />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" className="h-11" disabled={pending}>
          {field ? text.save : text.addField}
        </Button>
        {field ? (
          <>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              aria-label={`${text.up}: ${field.label}`}
              disabled={pending}
              onClick={() => act(() => moveBusinessTypeFieldAction(field.id, 'up'))}
            >
              <ArrowUp aria-hidden className="size-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              aria-label={`${text.down}: ${field.label}`}
              disabled={pending}
              onClick={() => act(() => moveBusinessTypeFieldAction(field.id, 'down'))}
            >
              <ArrowDown aria-hidden className="size-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={pending}
              onClick={() => act(() => setBusinessTypeFieldActiveAction(field.id, !field.isActive))}
            >
              {field.isActive ? text.switchOff : text.switchOn}
            </Button>
          </>
        ) : null}
      </div>
    </form>
  );
}

export function TypeActiveButton({ id, isActive }: { id: string; isActive: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="outline"
      className="h-11"
      disabled={pending}
      onClick={() =>
        start(async () => {
          await setBusinessTypeActiveAction(id, !isActive);
        })
      }
    >
      {isActive ? text.switchOff : text.switchOn}
    </Button>
  );
}

export function CopyFieldsButton({ id }: { id: string }) {
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col items-start gap-2">
      <Button
        type="button"
        variant="outline"
        className="h-11"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await copyFieldsAction(id);
            setMessage(result.ok ? fmt(text.copied, result.data) : result.error.message);
          })
        }
      >
        {text.copy}
      </Button>
      {message ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : null}
    </div>
  );
}
