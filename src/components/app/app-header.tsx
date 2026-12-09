import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { can, scopeOf, type PermissionSubject } from '@/shared/permissions/can';
import { STRINGS } from '@/shared/strings/en';
import { adminPages } from './admin-pages';
import { MainNav, type NavLink } from './main-nav';

/** Navigation is built from permissions only. scopeOf (not can) so that "assigned" users see list pages. */
export function AppHeader({
  subject,
  businessName,
  signOut,
}: {
  subject: PermissionSubject;
  businessName: string;
  signOut: () => Promise<void>;
}) {
  const all: (NavLink & { show: boolean })[] = [
    {
      href: '/dashboard',
      icon: 'home',
      label: STRINGS.nav.dashboard,
      show: !!scopeOf(subject, 'dashboard.view'),
    },
    {
      href: '/tickets',
      icon: 'tickets',
      label: STRINGS.nav.tickets,
      show: !!scopeOf(subject, 'ticket.read'),
    },
    { href: '/tickets/new', icon: 'new', label: STRINGS.nav.newTicket, show: can(subject, 'ticket.create') },
    {
      href: '/customers',
      icon: 'customers',
      label: STRINGS.nav.customers,
      show: scopeOf(subject, 'customer.read') === 'all',
    },
    { href: '/admin', icon: 'admin', label: STRINGS.nav.admin, show: adminPages(subject).length > 0 },
  ];
  const links = all.filter((link) => link.show).map(({ show: _show, ...link }) => link);

  return (
    <header className="border-b bg-card">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-2">
        <p className="min-w-0 truncate">
          <span className="block truncate font-semibold">{businessName}</span>
          <span className="block text-xs text-muted-foreground">{STRINGS.app.name}</span>
        </p>
        <form action={signOut}>
          <Button type="submit" variant="ghost" className="h-11 gap-2">
            <LogOut aria-hidden className="size-4" />
            {STRINGS.nav.signOut}
          </Button>
        </form>
      </div>
      <MainNav links={links} />
    </header>
  );
}
