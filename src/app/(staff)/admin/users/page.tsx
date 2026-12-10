import type { Metadata } from 'next';
import { PageHeader } from '@/components/app/page-header';
import { Panel } from '@/components/app/panel';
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
      <PageHeader
        title={STRINGS.users.title}
        description={
          billing.managed && billing.staffLimit !== null
            ? fmt(STRINGS.billing.limitLine, { count: billing.staffCount, limit: billing.staffLimit })
            : undefined
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <ul className="flex flex-col divide-y overflow-hidden rounded-2xl border bg-card shadow-card">
          {staff.map((member) => (
            <li key={member.membershipId} className="flex flex-wrap items-start gap-4 p-4 sm:p-5">
              <span
                aria-hidden
                className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary font-bold text-primary-foreground"
              >
                {member.displayName.slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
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
              </div>
            </li>
          ))}
        </ul>
        <Panel title={STRINGS.users.add} className="xl:sticky xl:top-20">
          <AddUserForm roles={roles} />
        </Panel>
      </div>
    </>
  );
}
