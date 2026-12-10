'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ErrorText, FormRow } from '@/components/app/form';
import { useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { createKeyAction } from './actions';

/** Makes an API key and shows it once (spec §8 Voice). */
export function NewKeyForm({ action }: { action: typeof createKeyAction }) {
  const STRINGS = useStrings();
  const v = STRINGS.voice;
  const router = useRouter();
  const [key, setKey] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const name = String(new FormData(form).get('name') ?? '');
    start(async () => {
      const result = await action({ name });
      if (!result.ok) {
        setError(result.error.fieldErrors?.name?.[0] ?? result.error.message);
        return;
      }
      setError(undefined);
      setKey(result.data.key);
      form.reset();
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <form onSubmit={send} noValidate aria-label={v.createKey} className="flex flex-wrap items-end gap-3">
        <FormRow id="key-name" label={v.keyName}>
          <Input id="key-name" name="name" maxLength={60} className="w-56" />
        </FormRow>
        <Button type="submit" className="h-11 px-4" disabled={pending}>
          {v.createKey}
        </Button>
      </form>
      <ErrorText message={error} />
      {key ? (
        <div role="status" className="rounded-lg border border-warning bg-warning-surface p-3 text-sm">
          <p className="mb-2">{v.newKey}</p>
          <code className="block break-all rounded bg-card px-2 py-1 font-mono text-xs select-all">
            {key}
          </code>
        </div>
      ) : null}
    </div>
  );
}
