'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { STRINGS } from '@/shared/strings/en';
import { signIn, type LoginState } from './actions';

export function LoginForm({ initialError, next }: { initialError?: string; next?: string | null }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(signIn, { error: initialError });
  return (
    <form action={action} className="flex flex-col gap-4">
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">{STRINGS.auth.email}</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          defaultValue={state.email}
          required
          className="h-11"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="password">{STRINGS.auth.password}</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="h-11"
        />
      </div>
      {state.error ? (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending} className="h-11">
        {pending ? STRINGS.auth.submitting : STRINGS.auth.submit}
      </Button>
      <Link
        href="/forgot-password"
        className="inline-flex min-h-11 items-center self-center text-sm text-primary"
      >
        {STRINGS.auth.forgot}
      </Link>
    </form>
  );
}
