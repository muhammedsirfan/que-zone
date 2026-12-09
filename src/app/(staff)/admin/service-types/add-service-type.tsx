'use client';

import { useState, useTransition } from 'react';
import { ErrorText, FormRow, NativeSelect } from '@/components/app/form';
import { useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { addServiceTypeAction } from './actions';

export interface TemplateChoice {
  /** `template:typeKey`, or empty for a blank start. */
  value: string;
  name: string;
  itemIdentifierLabel: string;
}

export function AddServiceType({
  presets,
  templates,
}: {
  presets: { id: string; name: string; isDefault: boolean }[];
  templates: TemplateChoice[];
}) {
  const STRINGS = useStrings();
  const text = STRINGS.serviceTypes;
  const [name, setName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [error, setError] = useState<string>();
  const [added, setAdded] = useState(false);
  const [pending, start] = useTransition();

  function choose(value: string) {
    const picked = templates.find((t) => t.value === value);
    if (picked) {
      setName(picked.name);
      setIdentifier(picked.itemIdentifierLabel);
    }
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const from = String(data.get('startFrom') ?? '');
    const [template, typeKey] = from.split(':');
    setAdded(false);
    start(async () => {
      const result = await addServiceTypeAction({
        name,
        itemIdentifierLabel: identifier,
        labelPresetId: String(data.get('labelPresetId') ?? ''),
        fromTemplate: from ? { template, typeKey } : undefined,
      });
      setError(result.ok ? undefined : result.error.message);
      setAdded(result.ok);
      if (result.ok) {
        setName('');
        setIdentifier('');
      }
    });
  }

  return (
    <form onSubmit={submit} aria-label={text.add} className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">{text.addHint}</p>
      <FormRow id="startFrom" label={text.startFrom}>
        <NativeSelect
          id="startFrom"
          name="startFrom"
          defaultValue=""
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">{text.blank}</option>
          {templates.map((t) => (
            <option key={t.value} value={t.value}>
              {t.name}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
      <FormRow id="new-name" label={text.name}>
        <Input
          id="new-name"
          required
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="h-11"
        />
      </FormRow>
      <FormRow id="new-identifier" label={text.identifierLabel}>
        <Input
          id="new-identifier"
          required
          maxLength={40}
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          className="h-11"
        />
      </FormRow>
      <FormRow id="new-preset" label={text.preset}>
        <NativeSelect
          id="new-preset"
          name="labelPresetId"
          defaultValue={(presets.find((preset) => preset.isDefault) ?? presets[0])?.id}
        >
          {presets.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.name}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
      <ErrorText message={error} />
      {added ? (
        <p role="status" className="text-sm">
          {text.added}
        </p>
      ) : null}
      <Button type="submit" className="h-11 self-start" disabled={pending}>
        {text.create}
      </Button>
    </form>
  );
}
