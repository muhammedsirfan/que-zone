import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { can, scopeOf, type PermissionSubject } from '@/shared/permissions/can';
import { STRINGS } from '@/shared/strings/en';

/** Navigation is built from permissions only. scopeOf (not can) so that "assigned" users see list pages. */
export function AppHeader({
  subject,
  signOut,
}: {
  subject: PermissionSubject;
  signOut: () => Promise<void>;
}) {
  const links = [
    { href: '/dashboard', label: STRINGS.nav.dashboard, show: !!scopeOf(subject, 'dashboard.view') },
    { href: '/tickets', label: STRINGS.nav.tickets, show: !!scopeOf(subject, 'ticket.read') },
    { href: '/tickets/new', label: STRINGS.nav.newTicket, show: can(subject, 'ticket.create') },
    { href: '/customers', label: STRINGS.nav.customers, show: scopeOf(subject, 'customer.read') === 'all' },
    { href: '/admin/users', label: STRINGS.nav.users, show: can(subject, 'user.manage') },
  ];
  return (
    <header className="border-b">
      <div className="mx-auto flex w-full max-w-5xl flex-wrap items-center justify-between gap-2 p-4">
        <span className="font-semibold">{STRINGS.app.name}</span>
        <form action={signOut}>
          <Button type="submit" variant="outline" className="h-11">
            {STRINGS.nav.signOut}
          </Button>
        </form>
        <nav className="flex w-full flex-wrap gap-x-4">
          {links
            .filter((link) => link.show)
            .map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="inline-flex min-h-11 items-center text-sm underline-offset-4 hover:underline"
              >
                {link.label}
              </Link>
            ))}
        </nav>
      </div>
    </header>
  );
}
