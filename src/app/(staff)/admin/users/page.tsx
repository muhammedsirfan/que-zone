import type { Metadata } from 'next';
import { PageTitle, Panel } from '@/components/app/panel';
import { Badge } from '@/components/ui/badge';
import { requireSession } from '@/server/auth/actor';
import { orNotFound } from '@/server/lib/or-not-found';
import { listRoles } from '@/server/services/permissions';
import { listStaff } from '@/server/services/users';
import { getStrings } from '@/server/auth/words';
import { getEntitlements } from '@/server/services/billing';
import { fmt } from '@/shared/strings/en';
import { AddUserForm, MemberControls } from './user-forms';

export async function generateMetadata(): Promise<Metadata> {
  const STRINGS = await getStrings();
  return { title: STRINGS.users.title };
}

export default async function UsersPage() {
  const STRINGS = await getStrings();
  const { actor } = await requireSession();
  const staff = await orNotFound(listStaff(actor));
  const roles = await listRoles(actor);
  const billing = await getEntitlements(actor.businessId);
  return (
    <>
      <PageTitle>{STRINGS.users.title}</PageTitle>
      {billing.managed && billing.staffLimit !== null ? (
        <p className="mb-4 text-sm text-muted-foreground">
          {fmt(STRINGS.billing.limitLine, { count: billing.staffCount, limit: billing.staffLimit })}
        </p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {staff.map((member) => (
          <li key={member.membershipId} className="rounded-xl border bg-card shadow-sm p-4">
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
      <Panel title={STRINGS.users.add} className="mt-6">
        <AddUserForm roles={roles} />
      </Panel>
    </>
  );
}
