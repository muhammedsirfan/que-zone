'use client';

import { useState, useTransition } from 'react';
import { ErrorText, FormRow, NativeSelect } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useStrings } from '@/components/app/vocabulary';
import { saveServiceTypeAction } from './actions';

export function ServiceTypeForm({
  type,
  presets,
}: {
  type: { id: string; name: string; itemIdentifierLabel: string; labelPresetId: string };
  presets: { id: string; name: string }[];
}) {
  const STRINGS = useStrings();
  const text = STRINGS.serviceTypes;
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (name: string) => String(data.get(name) ?? '');
    setSaved(false);
    start(async () => {
      const result = await saveServiceTypeAction({
        id: type.id,
        name: value('name'),
        itemIdentifierLabel: value('itemIdentifierLabel'),
        labelPresetId: value('labelPresetId'),
      });
      setError(result.ok ? undefined : result.error.message);
      setSaved(result.ok);
    });
  }

  return (
    <form onSubmit={submit} aria-label={type.name} className="flex flex-col gap-4">
      <FormRow id={`${type.id}-name`} label={text.name} required>
        <Input
          id={`${type.id}-name`}
          name="name"
          required
          maxLength={60}
          defaultValue={type.name}
          className="h-11"
        />
      </FormRow>
      <FormRow id={`${type.id}-identifier`} label={text.identifierLabel} required>
        <Input
          id={`${type.id}-identifier`}
          name="itemIdentifierLabel"
          required
          maxLength={40}
          defaultValue={type.itemIdentifierLabel}
          className="h-11"
        />
      </FormRow>
      <FormRow id={`${type.id}-preset`} label={text.preset}>
        <NativeSelect id={`${type.id}-preset`} name="labelPresetId" defaultValue={type.labelPresetId}>
          {presets.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
      <ErrorText message={error} />
      {saved ? (
        <p role="status" className="text-sm">
          {STRINGS.presets.saved}
        </p>
      ) : null}
      <Button type="submit" className="h-11 self-start" disabled={pending}>
        {pending ? STRINGS.common.saving : STRINGS.common.save}
      </Button>
    </form>
  );
}
