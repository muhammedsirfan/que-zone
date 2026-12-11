'use client';

import { Menu, MoreHorizontal } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { useStrings } from '@/components/app/vocabulary';
import { NAV_ICONS } from './nav-icons';
import { activeHref, type NavModel } from './nav-model';
import { SearchButton } from './search-button';
import { BrandMark, BrandName, SidebarBody, type ShellBrand, type ShellUser } from './sidebar';

/**
 * Phones and tablets: a slim top bar and a bottom bar within thumb reach. "More" and the menu button open
 * the whole menu in a sheet from the left.
 */
export function MobileNav({
  model,
  brand,
  user,
  searchable,
  signOut,
  bell,
}: {
  searchable: boolean;
  bell?: React.ReactNode;
  model: NavModel;
  brand: ShellBrand;
  user: ShellUser;
  signOut: () => Promise<void>;
}) {
  const text = useStrings().nav;
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const active = activeHref(model.bottom, pathname);
  const close = () => setOpen(false);

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center gap-2 border-b bg-card px-3 py-2 lg:hidden print:hidden">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex size-11 items-center justify-center rounded-lg hover:bg-muted"
          title={text.openMenu}
        >
          <Menu aria-hidden className="size-5" />
          <span className="sr-only">{text.openMenu}</span>
        </button>
        <BrandMark brand={brand} size="sm" />
        <span className="min-w-0 flex-1 truncate font-semibold">
          <BrandName brand={brand} />
        </span>
        {searchable ? <SearchButton variant="icon" /> : null}
        {bell}
      </header>

      <nav
        aria-label={text.quick}
        className="fixed inset-x-0 bottom-0 z-30 border-t bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden print:hidden"
      >
        <ul className="mx-auto flex max-w-2xl">
          {model.bottom.map((item) => {
            const Icon = NAV_ICONS[item.icon];
            return (
              <li key={item.href} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={item.href === active ? 'page' : undefined}
                  className="relative flex min-h-14 flex-col items-center justify-center gap-1 text-xs text-muted-foreground aria-[current=page]:font-semibold aria-[current=page]:text-primary"
                >
                  <Icon aria-hidden className="size-5" />
                  {item.label}
                  {item.badge ? (
                    <span className="absolute top-1.5 left-1/2 ml-2 rounded-full bg-primary px-1.5 text-[10px] font-semibold text-primary-foreground">
                      {item.badge}
                    </span>
                  ) : null}
                </Link>
              </li>
            );
          })}
          <li className="flex-1">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="flex min-h-14 w-full flex-col items-center justify-center gap-1 text-xs text-muted-foreground"
            >
              <MoreHorizontal aria-hidden className="size-5" />
              {text.more}
            </button>
          </li>
        </ul>
      </nav>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" showCloseButton={false} className="w-72 p-4 lg:hidden">
          <SheetTitle className="sr-only">{text.label}</SheetTitle>
          <SidebarBody
            model={model}
            brand={brand}
            user={user}
            folded={false}
            searchable={searchable}
            signOut={signOut}
            onNavigate={close}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
