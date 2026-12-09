'use client';

import { useState, useTransition } from 'react';
import { ErrorText } from '@/components/app/form';
import { useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { setServiceTypeActiveAction } from './actions';

/** Switches a service type off or on. A switched-off type is not offered for new tickets. */
export function TypeActiveButton({ id, isActive }: { id: string; isActive: boolean }) {
  const STRINGS = useStrings();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-col gap-2">
      <Button
        type="button"
        variant="outline"
        className="h-11 self-start"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await setServiceTypeActiveAction(id, !isActive);
            setError(result.ok ? undefined : result.error.message);
          })
        }
      >
        {isActive ? STRINGS.serviceTypes.archive : STRINGS.serviceTypes.restore}
      </Button>
      <ErrorText message={error} />
    </div>
  );
}
