'use client';

import { Home, PlusCircle, ScanLine, Ticket, UserCog, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useStrings } from '@/components/app/vocabulary';

const ICONS = {
  home: Home,
  tickets: Ticket,
  new: PlusCircle,
  scan: ScanLine,
  customers: Users,
  admin: UserCog,
};

export interface NavLink {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
}

/** A tab bar within thumb reach on phones and tablets; a column in the sidebar on computers. */
export function MainNav({ links }: { links: NavLink[] }) {
  const STRINGS = useStrings();
  const pathname = usePathname();
  // The most specific link wins, so "/tickets/new" does not also light up "Tickets".
  const active = links
    .filter((link) => pathname === link.href || pathname.startsWith(`${link.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <nav
      aria-label={STRINGS.nav.label}
      className="fixed inset-x-0 bottom-0 z-20 border-t bg-card pb-[env(safe-area-inset-bottom)] lg:static lg:border-t-0 lg:bg-transparent lg:pb-0"
    >
      <ul className="mx-auto flex w-full max-w-2xl lg:flex-col lg:gap-1">
        {links.map((link) => {
          const Icon = ICONS[link.icon];
          return (
            <li key={link.href} className="flex-1 lg:flex-none">
              <Link
                href={link.href}
                aria-current={link.href === active ? 'page' : undefined}
                className="flex min-h-14 flex-col items-center justify-center gap-1 text-xs text-muted-foreground transition-colors aria-[current=page]:font-semibold aria-[current=page]:text-primary lg:min-h-11 lg:flex-row lg:justify-start lg:gap-3 lg:rounded-lg lg:px-3 lg:text-sm lg:font-medium lg:hover:bg-muted lg:hover:text-foreground lg:aria-[current=page]:bg-muted lg:aria-[current=page]:text-foreground"
              >
                <Icon aria-hidden className="size-5 lg:size-4" />
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
