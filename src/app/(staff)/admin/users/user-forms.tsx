'use client';

import { useState, useTransition } from 'react';
import { ErrorText, FormRow, NativeSelect } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { fmt } from '@/shared/strings/en';
import { useStrings } from '@/components/app/vocabulary';
import { createStaffAction, deactivateAction, setRoleAction } from './actions';

type Role = { key: string; name: string };

function RoleOptions({ roles }: { roles: Role[] }) {
  return roles.map((role) => (
    <option key={role.key} value={role.key}>
      {role.name}
    </option>
  ));
}

export function AddUserForm({ roles }: { roles: Role[] }) {
  const STRINGS = useStrings();
  const [password, setPassword] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const input = Object.fromEntries(new FormData(form));
    start(async () => {
      const result = await createStaffAction(input);
      setPassword(result.ok ? result.data.temporaryPassword : undefined);
      if (!result.ok) {
        return setError(Object.values(result.error.fieldErrors ?? {})[0]?.[0] ?? result.error.message);
      }
      setError(undefined);
      form.reset();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <FormRow id="displayName" label={STRINGS.users.name} required>
        <Input id="displayName" name="displayName" autoComplete="off" required className="h-11" />
      </FormRow>
      <FormRow id="email" label={STRINGS.users.email} required>
        <Input id="email" name="email" type="email" autoComplete="off" required className="h-11" />
      </FormRow>
      <FormRow id="roleKey" label={STRINGS.users.role} required>
        {/* No role is picked for you: the first one in the list is usually Admin. */}
        <NativeSelect id="roleKey" name="roleKey" required defaultValue="">
          <option value="" disabled>
            {STRINGS.users.chooseRole}
          </option>
          <RoleOptions roles={roles} />
        </NativeSelect>
      </FormRow>
      <ErrorText message={error} />
      {password ? (
        <p role="status" className="rounded-xl border p-3 text-sm">
          {STRINGS.users.created} <code className="font-mono text-base select-all">{password}</code>
        </p>
      ) : null}
      <Button type="submit" className="h-11 self-start" disabled={pending}>
        {pending ? STRINGS.common.saving : STRINGS.users.add}
      </Button>
    </form>
  );
}

export function MemberControls({
  membershipId,
  name,
  roleKey,
  roles,
}: {
  membershipId: string;
  name: string;
  roleKey: string;
  roles: Role[];
}) {
  const STRINGS = useStrings();
  const [selected, setSelected] = useState(roleKey);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const run = (work: () => ReturnType<typeof deactivateAction>) =>
    start(async () => {
      const result = await work();
      setError(result.ok ? undefined : result.error.message);
    });

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <NativeSelect
        aria-label={fmt(STRINGS.users.roleOf, { name })}
        className="w-auto"
        value={selected}
        onChange={(event) => setSelected(event.target.value)}
      >
        <RoleOptions roles={roles} />
      </NativeSelect>
      <Button
        type="button"
        variant="outline"
        className="h-11"
        disabled={pending || selected === roleKey}
        onClick={() => run(() => setRoleAction({ membershipId, roleKey: selected }))}
      >
        {STRINGS.users.changeRole}
      </Button>
      <Button
        type="button"
        variant="destructive"
        className="h-11"
        disabled={pending}
        onClick={() => run(() => deactivateAction({ membershipId }))}
      >
        {STRINGS.users.deactivate}
      </Button>
      <ErrorText message={error} />
    </div>
  );
}
