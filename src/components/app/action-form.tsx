'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { ErrorText } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { STRINGS } from '@/shared/strings/en';

type Result =
  | { ok: true; data?: unknown }
  | { ok: false; error: { message: string; fieldErrors?: Record<string, string[]> } };

/**
 * A small form that sends its fields (as text, checkboxes as 'on') to a server action bound on the server,
 * then refreshes the page. For the many one-purpose billing and platform forms.
 */
export function ActionForm({
  action,
  submit,
  done = STRINGS.common.saved,
  confirm,
  variant = 'default',
  label,
  className = 'flex flex-col gap-4',
  children,
}: {
  action: (input: Record<string, string>) => Promise<Result>;
  submit: string;
  /** Shown after success. Text only: a server page cannot pass a function to this client form. */
  done?: string;
  /** Asked before sending, for actions that are hard to undo. */
  confirm?: string;
  variant?: 'default' | 'outline' | 'destructive';
  label?: string;
  className?: string;
  children?: React.ReactNode;
}) {
  const router = useRouter();
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [pending, start] = useTransition();

  function send(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirm && !window.confirm(confirm)) return;
    const input = Object.fromEntries(
      [...new FormData(event.currentTarget).entries()].map(([key, value]) => [key, String(value)]),
    );
    setMessage(undefined);
    start(async () => {
      const result = await action(input);
      if (!result.ok) {
        setError(Object.values(result.error.fieldErrors ?? {})[0]?.[0] ?? result.error.message);
        return;
      }
      setError(undefined);
      setMessage(done);
      router.refresh();
    });
  }

  return (
    <form onSubmit={send} noValidate aria-label={label ?? submit} className={className}>
      {children}
      <ErrorText message={error} />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" variant={variant} className="h-11 self-start px-4" disabled={pending}>
          {submit}
        </Button>
        {message ? (
          <p role="status" className="text-sm text-success">
            {message}
          </p>
        ) : null}
      </div>
    </form>
  );
}
