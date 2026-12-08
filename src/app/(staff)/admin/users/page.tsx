import type { Metadata } from 'next';
import { Badge } from '@/components/ui/badge';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { listRoles } from '@/server/services/permissions';
import { listStaff } from '@/server/services/users';
import { STRINGS } from '@/shared/strings/en';
import { AddUserForm, MemberControls } from './user-forms';

export const metadata: Metadata = { title: STRINGS.users.title };

export default async function UsersPage() {
  const { actor } = await requireSession();
  const staff = await orNotFound(listStaff(actor));
  const roles = await listRoles(actor);
  return (
    <>
      <h1 className="mb-4 text-2xl font-semibold">{STRINGS.users.title}</h1>
      <ul className="flex flex-col gap-2">
        {staff.map((member) => (
          <li key={member.membershipId} className="rounded-xl border p-3">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{member.displayName}</span>
              <Badge variant="secondary">{member.roleName}</Badge>
              <Badge variant="outline">
                {member.isActive ? STRINGS.users.active : STRINGS.users.inactive}
              </Badge>
            </p>
            <p className="text-sm text-muted-foreground">{member.email}</p>
            {member.isActive && member.userId !== actor.userId ? (
              <MemberControls
                membershipId={member.membershipId}
                name={member.displayName}
                roleKey={member.roleKey}
                roles={roles}
              />
            ) : null}
          </li>
        ))}
      </ul>
      <h2 className="mt-8 mb-3 text-lg font-semibold">{STRINGS.users.add}</h2>
      <AddUserForm roles={roles} />
    </>
  );
}
