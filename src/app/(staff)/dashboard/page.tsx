import type { Metadata } from 'next';
import { requireSession } from '@/server/auth/actor';
import { fmt, STRINGS } from '@/shared/strings/en';

export const metadata: Metadata = { title: STRINGS.dashboard.title };

export default async function DashboardPage() {
  const { member, roleNames } = await requireSession();
  return (
    <>
      <h1 className="text-2xl font-semibold">{STRINGS.dashboard.title}</h1>
      <p className="mt-2">{fmt(STRINGS.dashboard.welcome, { name: member.displayName })}</p>
      <p className="text-muted-foreground">{fmt(STRINGS.dashboard.roles, { roles: roleNames.join(', ') })}</p>
    </>
  );
}
