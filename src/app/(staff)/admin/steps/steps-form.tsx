'use client';

import { SaveBar } from '@/components/app/save-bar';
import { useState, useTransition } from 'react';
import { FormRow } from '@/components/app/form';
import { useStrings } from '@/components/app/vocabulary';
import { Input } from '@/components/ui/input';
import { fmt } from '@/shared/strings/en';
import { renameStepsAction } from './actions';

interface Labels {
  stages: { id: string; key: string; name: string; publicLabel: string }[];
  transitions: { id: string; fromKey: string; toKey: string; label: string }[];
}

export function StepsForm({
  serviceTypeId,
  name,
  labels,
}: {
  serviceTypeId: string;
  name: string;
  labels: Labels;
}) {
  const STRINGS = useStrings();
  const text = STRINGS.steps;
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const [pending, start] = useTransition();
  const stageName = new Map(labels.stages.map((s) => [s.key, s.name]));

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const value = (field: string) => String(data.get(field) ?? '');
    setSaved(false);
    start(async () => {
      const result = await renameStepsAction(serviceTypeId, {
        stages: labels.stages.map((s) => ({
          id: s.id,
          name: value(`name-${s.id}`),
          publicLabel: value(`public-${s.id}`),
        })),
        transitions: labels.transitions.map((t) => ({ id: t.id, label: value(`button-${t.id}`) })),
      });
      setError(result.ok ? undefined : result.error.message);
      setSaved(result.ok);
    });
  }

  return (
    <form onSubmit={submit} aria-label={name} className="flex flex-col gap-4">
      <h3 className="font-semibold">{text.stepsTitle}</h3>
      {labels.stages.map((stage) => (
        <div key={stage.id} className="grid gap-3 sm:grid-cols-2">
          <FormRow id={`name-${stage.id}`} label={`${text.stepName}: ${stage.name}`} required>
            <Input
              id={`name-${stage.id}`}
              name={`name-${stage.id}`}
              required
              maxLength={60}
              defaultValue={stage.name}
              className="h-11"
            />
          </FormRow>
          <FormRow id={`public-${stage.id}`} label={text.publicLabel} required>
            <Input
              id={`public-${stage.id}`}
              name={`public-${stage.id}`}
              required
              maxLength={60}
              defaultValue={stage.publicLabel}
              className="h-11"
            />
          </FormRow>
        </div>
      ))}
      <h3 className="mt-2 font-semibold">{text.buttonsTitle}</h3>
      {labels.transitions.map((edge) => (
        <FormRow
          key={edge.id}
          id={`button-${edge.id}`}
          label={fmt(text.button, {
            from: stageName.get(edge.fromKey) ?? edge.fromKey,
            to: stageName.get(edge.toKey) ?? edge.toKey,
          })}
          required
        >
          <Input
            id={`button-${edge.id}`}
            name={`button-${edge.id}`}
            required
            maxLength={60}
            defaultValue={edge.label}
            className="h-11"
          />
        </FormRow>
      ))}
      <SaveBar
        pending={pending}
        error={error}
        saved={saved}
        savedText={text.saved}
        label={text.save}
        pendingLabel={STRINGS.common.saving}
      />
    </form>
  );
}
