'use client';

import { Button } from '@/components/ui/button';
import { STRINGS } from '@/shared/strings/en';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-4 p-4">
      <p role="alert">{STRINGS.errors.QZ_INTERNAL}</p>
      <Button onClick={reset}>{STRINGS.errors.retry}</Button>
    </main>
  );
}
