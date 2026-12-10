'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ErrorText, FormRow } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DEFAULT_VOCABULARY, WORD_KEYS, type Vocabulary } from '@/shared/domain/vocabulary';
import type { BusinessType } from '@/shared/schemas/business-types';
import { STRINGS } from '@/shared/strings/en';
import { saveBusinessTypeAction } from './actions';

/** Adds a business type (no `type`) or changes one. */
export function BusinessTypeForm({ type }: { type?: BusinessType }) {
  const text = STRINGS.platform.types;
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [error, setError] = useState<string>();
  const [done, setDone] = useState<string>();
  const [pending, start] = useTransition();
  const words: Vocabulary = type?.vocabulary ?? DEFAULT_VOCABULARY;
  const prefix = type ? `type-${type.id}` : 'new-type';

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const value = (name: string) => String(data.get(name) ?? '');
    const vocabulary = Object.fromEntries(
      WORD_KEYS.map((key) => [key, { one: value(`${key}.one`), many: value(`${key}.many`) }]),
    );
    setDone(undefined);
    start(async () => {
      const result = await saveBusinessTypeAction({
        id: type?.id,
        name: value('name'),
        description: value('description'),
        serviceName: value('serviceName'),
        itemIdentifierLabel: value('itemIdentifierLabel'),
        labelWidthMm: value('labelWidthMm'),
        labelHeightMm: value('labelHeightMm'),
        vocabulary,
      });
      if (!result.ok) {
        setErrors(result.error.fieldErrors ?? {});
        setError(result.error.fieldErrors ? undefined : result.error.message);
        return;
      }
      setErrors({});
      setError(undefined);
      if (type) setDone(text.saved);
      else router.push(`/platform/business-types/${result.data.id}`);
    });
  }

  const fieldError = (name: string) => errors[name]?.[0];
  const id = (name: string) => `${prefix}-${name}`;
  return (
    <form
      onSubmit={submit}
      noValidate
      className="flex flex-col gap-5"
      aria-label={type ? type.name : text.add}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <FormRow id={id('name')} label={text.name} error={fieldError('name')}>
          <Input id={id('name')} name="name" defaultValue={type?.name} autoComplete="off" />
        </FormRow>
        <FormRow id={id('description')} label={text.description} error={fieldError('description')}>
          <Input id={id('description')} name="description" defaultValue={type?.description} />
        </FormRow>
        <FormRow id={id('serviceName')} label={text.serviceName} error={fieldError('serviceName')}>
          <Input id={id('serviceName')} name="serviceName" defaultValue={type?.serviceName} />
          <p className="text-sm text-muted-foreground">{text.serviceHint}</p>
        </FormRow>
        <FormRow
          id={id('itemIdentifierLabel')}
          label={text.identifier}
          error={fieldError('itemIdentifierLabel')}
        >
          <Input
            id={id('itemIdentifierLabel')}
            name="itemIdentifierLabel"
            defaultValue={type?.itemIdentifierLabel}
          />
          <p className="text-sm text-muted-foreground">{text.identifierHint}</p>
        </FormRow>
        <FormRow id={id('labelWidthMm')} label={text.widthMm} error={fieldError('labelWidthMm')}>
          <Input
            id={id('labelWidthMm')}
            name="labelWidthMm"
            type="number"
            min={10}
            max={200}
            defaultValue={type?.labelWidthMm ?? 50}
          />
        </FormRow>
        <FormRow id={id('labelHeightMm')} label={text.heightMm} error={fieldError('labelHeightMm')}>
          <Input
            id={id('labelHeightMm')}
            name="labelHeightMm"
            type="number"
            min={10}
            max={200}
            defaultValue={type?.labelHeightMm ?? 25}
          />
        </FormRow>
      </div>
      <fieldset className="flex flex-col gap-3">
        <legend className="font-medium">{text.words}</legend>
        <p className="text-sm text-muted-foreground">{text.wordsHint}</p>
        {WORD_KEYS.map((key) => (
          <div key={key} className="grid grid-cols-[6rem_1fr_1fr] items-end gap-3">
            <span className="pb-3 text-sm font-medium">{text.wordNames[key]}</span>
            <FormRow id={id(`${key}-one`)} label={text.one}>
              <Input id={id(`${key}-one`)} name={`${key}.one`} defaultValue={words[key].one} />
            </FormRow>
            <FormRow id={id(`${key}-many`)} label={text.many}>
              <Input id={id(`${key}-many`)} name={`${key}.many`} defaultValue={words[key].many} />
            </FormRow>
          </div>
        ))}
      </fieldset>
      <ErrorText message={error} />
      <div className="flex items-center gap-3">
        <Button type="submit" className="h-11 px-5" disabled={pending}>
          {pending ? text.saving : type ? text.save : text.add}
        </Button>
        {done ? (
          <p role="status" className="text-sm text-success">
            {done}
          </p>
        ) : null}
      </div>
    </form>
  );
}
