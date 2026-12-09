'use client';

import { useState, useTransition } from 'react';
import { ErrorText } from '@/components/app/form';
import { useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { setDefaultPresetAction } from './actions';

export function MakeDefault({ id }: { id: string }) {
  const STRINGS = useStrings();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-11"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await setDefaultPresetAction(id);
            setError(result.ok ? undefined : result.error.message);
          })
        }
      >
        {STRINGS.presets.makeDefault}
      </Button>
      <ErrorText message={error} />
    </>
  );
}
