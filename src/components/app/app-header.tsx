import { LogOut } from 'lucide-react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { can, scopeOf, type PermissionSubject } from '@/shared/permissions/can';
import { getStrings } from '@/server/auth/words';
import { fmt } from '@/shared/strings/en';
import { adminPages } from './admin-pages';
import { MainNav, type NavLink } from './main-nav';

/**
 * The business's own brand and the menu: a slim bar on top of a phone or tablet, a sidebar on a
 * computer. Navigation is built from permissions only; scopeOf (not can) so that "assigned" users see
 * list pages.
 */
export async function AppHeader({
  subject,
  brand,
  userName,
  roleNames,
  signOut,
}: {
  subject: PermissionSubject;
  brand: { name: string; logoUrl: string | null };
  userName: string;
  roleNames: string[];
  signOut: () => Promise<void>;
}) {
  const STRINGS = await getStrings();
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
    <header className="flex items-center justify-between gap-3 border-b bg-card px-4 py-2 shadow-sm lg:shadow-none lg:sticky lg:top-0 lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:items-stretch lg:justify-start lg:gap-6 lg:border-r-0 lg:border-b-0 lg:bg-slate-900 lg:px-3 lg:py-5 lg:text-slate-100 print:hidden">
      <p className="flex min-w-0 items-center gap-3 lg:px-2">
        {brand.logoUrl ? (
          <Image
            src={brand.logoUrl}
            alt=""
            width={32}
            height={32}
            unoptimized
            className="size-8 shrink-0 rounded-md object-contain"
          />
        ) : (
          <span
            aria-hidden
            className="flex size-8 shrink-0 items-center justify-center rounded-md bg-primary font-semibold text-primary-foreground"
          >
            {brand.name.slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className="truncate font-semibold lg:whitespace-normal lg:text-white">{brand.name}</span>
      </p>

      <MainNav links={links} />

      <div className="flex min-w-0 items-center gap-2 lg:mt-auto lg:justify-between lg:rounded-xl lg:bg-white/10 lg:p-2">
        <span
          aria-hidden
          className="hidden size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground lg:flex"
        >
          {userName.slice(0, 1).toUpperCase()}
        </span>
        <p className="min-w-0 flex-1 text-right text-xs lg:text-left">
          <span className="block truncate font-medium">{userName}</span>
          <span className="block truncate text-muted-foreground lg:text-slate-400">
            {fmt(STRINGS.dashboard.roles, { roles: roleNames.join(', ') })}
          </span>
        </p>
        <form action={signOut}>
          <Button
            type="submit"
            variant="ghost"
            className="size-11 lg:text-slate-300 lg:hover:bg-white/10 lg:hover:text-white"
            title={STRINGS.nav.signOut}
          >
            <LogOut aria-hidden className="size-4" />
            <span className="sr-only">{STRINGS.nav.signOut}</span>
          </Button>
        </form>
      </div>
    </header>
  );
}
