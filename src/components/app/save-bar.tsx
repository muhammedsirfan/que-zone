'use client';

import { Button } from '@/components/ui/button';
import { ErrorText } from './form';

/**
 * The end of a long settings form: the save button, what went wrong and "Saved", in a bar that stays in view
 * while the page scrolls (above the phone's bottom menu), so nobody has to hunt for the button.
 */
export function SaveBar({
  pending,
  error,
  saved,
  savedText,
  label,
  pendingLabel,
}: {
  pending: boolean;
  error?: string;
  saved?: boolean;
  savedText: string;
  label: string;
  pendingLabel: string;
}) {
  return (
    <div className="sticky bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-20 -mx-1 flex flex-wrap items-center gap-3 rounded-2xl border bg-card/95 px-4 py-3 shadow-md backdrop-blur lg:bottom-4">
      <Button type="submit" className="h-11 px-6" disabled={pending}>
        {pending ? pendingLabel : label}
      </Button>
      {saved && !pending ? (
        <p role="status" className="text-sm text-success">
          {savedText}
        </p>
      ) : null}
      <div className="min-w-0 flex-1">
        <ErrorText message={error} />
      </div>
    </div>
  );
}
