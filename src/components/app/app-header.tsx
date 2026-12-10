import { LogOut } from 'lucide-react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { can, scopeOf, type PermissionSubject } from '@/shared/permissions/can';
import { getStrings } from '@/server/auth/words';
import { fmt } from '@/shared/strings/en';
import { commandSearchAction } from '@/app/(staff)/command-actions';
import { adminPages } from './admin-pages';
import { CommandBar, type CommandLink } from './command-bar';
import { MainNav, type NavLink } from './main-nav';
import { ThemeToggle } from './theme-toggle';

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
    { href: '/scan', icon: 'scan', label: STRINGS.nav.scan, show: !!scopeOf(subject, 'ticket.read') },
    {
      href: '/customers',
      icon: 'customers',
      label: STRINGS.nav.customers,
      show: scopeOf(subject, 'customer.read') === 'all',
    },
    { href: '/admin', icon: 'admin', label: STRINGS.nav.admin, show: adminPages(subject).length > 0 },
  ];
  const links = all.filter((link) => link.show).map(({ show: _show, ...link }) => link);
  // The command bar offers the same places, plus each admin screen; "new" and "scan" are actions.
  const isAction = (href: string) => href === '/tickets/new' || href === '/scan';
  const commandPages: CommandLink[] = [
    ...links.filter((link) => !isAction(link.href)).map(({ href, label }) => ({ href, label })),
    ...adminPages(subject).map(({ href, title }) => ({ href, label: title })),
  ];
  const commandActions: CommandLink[] = links
    .filter((link) => isAction(link.href))
    .map(({ href, label }) => ({ href, label }));

  return (
    <header className="flex items-center justify-between gap-3 border-b bg-card px-4 py-2 lg:sticky lg:top-0 lg:h-dvh lg:w-60 lg:shrink-0 lg:flex-col lg:items-stretch lg:justify-start lg:gap-6 lg:border-r lg:border-b-0 lg:px-3 lg:py-5 print:hidden">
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
        <span className="truncate font-semibold lg:whitespace-normal">{brand.name}</span>
      </p>

      <div className="ml-auto lg:ml-0">
        <CommandBar pages={commandPages} actions={commandActions} search={commandSearchAction} />
      </div>

      <MainNav links={links} />

      <div className="flex min-w-0 items-center gap-2 lg:mt-auto lg:flex-wrap lg:rounded-lg lg:border lg:p-2">
        <span
          aria-hidden
          className="hidden size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-medium text-foreground lg:flex"
        >
          {userName.slice(0, 1).toUpperCase()}
        </span>
        <p className="min-w-0 flex-1 text-right text-xs lg:text-left">
          <span className="block truncate font-medium">{userName}</span>
          <span className="block truncate text-muted-foreground">
            {fmt(STRINGS.dashboard.roles, { roles: roleNames.join(', ') })}
          </span>
        </p>
        {/* On a computer the buttons get their own row, so the name is not cut short. */}
        <div className="flex items-center lg:w-full lg:justify-between lg:border-t lg:pt-1">
          <ThemeToggle />
          <form action={signOut}>
            <Button
              type="submit"
              variant="ghost"
              className="size-11 text-muted-foreground hover:text-foreground"
              title={STRINGS.nav.signOut}
            >
              <LogOut aria-hidden className="size-4" />
              <span className="sr-only">{STRINGS.nav.signOut}</span>
            </Button>
          </form>
        </div>
      </div>
    </header>
  );
}
