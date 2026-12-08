'use client';

import { Home, PlusCircle, Ticket, UserCog, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { STRINGS } from '@/shared/strings/en';

const ICONS = { home: Home, tickets: Ticket, new: PlusCircle, customers: Users, users: UserCog };

export interface NavLink {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
}

/** A tab bar within thumb reach on phones; a row under the header on larger screens. */
export function MainNav({ links }: { links: NavLink[] }) {
  const pathname = usePathname();
  // The most specific link wins, so "/tickets/new" does not also light up "Tickets".
  const active = links
    .filter((link) => pathname === link.href || pathname.startsWith(`${link.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;

  return (
    <nav
      aria-label={STRINGS.nav.label}
      className="fixed inset-x-0 bottom-0 z-20 border-t bg-card pb-[env(safe-area-inset-bottom)] sm:static sm:border-t-0 sm:pb-0"
    >
      <ul className="mx-auto flex w-full max-w-5xl sm:gap-1 sm:px-2">
        {links.map((link) => {
          const Icon = ICONS[link.icon];
          return (
            <li key={link.href} className="flex-1 sm:flex-none">
              <Link
                href={link.href}
                aria-current={link.href === active ? 'page' : undefined}
                className="flex min-h-14 flex-col items-center justify-center gap-0.5 text-xs text-muted-foreground aria-[current=page]:font-semibold aria-[current=page]:text-primary sm:min-h-11 sm:flex-row sm:gap-2 sm:border-b-2 sm:border-transparent sm:px-3 sm:text-sm sm:aria-[current=page]:border-primary"
              >
                <Icon aria-hidden className="size-5 sm:size-4" />
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
