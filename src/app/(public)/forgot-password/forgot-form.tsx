'use client';

import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { STRINGS } from '@/shared/strings/en';
import { requestReset, type ForgotState } from './actions';

export function ForgotForm({ failed }: { failed: boolean }) {
  const [state, action, pending] = useActionState<ForgotState, FormData>(requestReset, {
    error: failed ? STRINGS.auth.forgotFailed : undefined,
  });
  if (state.sent) return <p role="status">{STRINGS.auth.forgotSent}</p>;
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">{STRINGS.auth.email}</Label>
        <Input id="email" name="email" type="email" autoComplete="username" required className="h-11" />
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending} className="h-11">
        {STRINGS.auth.forgotSubmit}
      </Button>
    </form>
  );
}
