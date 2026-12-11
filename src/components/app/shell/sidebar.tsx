'use client';

import { ChevronDown, KeyRound, LogOut, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, useTransition } from 'react';
import { cn } from 'cn';
import { ConfirmDialog } from '@/components/app/confirm-dialog';
import { CueMark } from '@/components/app/cue-mark';
import { ThemeToggle } from '@/components/app/theme-toggle';
import { useStrings } from '@/components/app/vocabulary';
import { fmt } from '@/shared/strings/en';
import { NAV_ICONS } from './nav-icons';
import { activeHref, FOLD_COOKIE, type NavGroup, type NavItem, type NavModel } from './nav-model';
import { SearchButton } from './search-button';

export interface ShellBrand {
  name: string;
  logoUrl: string | null;
  /** The platform shows the Cue Zone logo instead of a company initial. */
  mark?: 'cue';
}

export interface ShellUser {
  name: string;
  detail: string;
  /** Where this person changes their password, when they can. */
  passwordHref?: string;
}

/** The name beside the mark. For Cue Zone the first word is green, as in the logo (the deep green on light: 4.5:1). */
export function BrandName({ brand }: { brand: ShellBrand }) {
  if (brand.mark !== 'cue') return <>{brand.name}</>;
  const [first, ...rest] = brand.name.split(' ');
  return (
    <>
      <span className="text-cue-deep dark:text-cue-bright">{first}</span> {rest.join(' ')}
    </>
  );
}

export function BrandMark({ brand, size = 'md' }: { brand: ShellBrand; size?: 'md' | 'sm' }) {
  const box = size === 'md' ? 'size-9' : 'size-8';
  if (brand.mark === 'cue') return <CueMark className={box} />;
  if (brand.logoUrl) {
    return (
      <Image
        src={brand.logoUrl}
        alt=""
        width={36}
        height={36}
        unoptimized
        className={cn(box, 'shrink-0 rounded-lg object-contain')}
      />
    );
  }
  return (
    <span
      aria-hidden
      className={cn(
        box,
        'flex shrink-0 items-center justify-center rounded-[28%] bg-primary font-bold text-primary-foreground shadow-sm',
      )}
    >
      {brand.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function ItemLink({
  item,
  current,
  folded,
  onNavigate,
}: {
  item: NavItem;
  current: boolean;
  folded: boolean;
  onNavigate?: () => void;
}) {
  const Icon = NAV_ICONS[item.icon];
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={current ? 'page' : undefined}
      title={folded ? item.label : undefined}
      className={cn(
        'relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-[13.5px] font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent/70 hover:text-foreground',
        'aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-semibold aria-[current=page]:text-foreground aria-[current=page]:shadow-card',
        folded && 'justify-center px-0',
      )}
    >
      <Icon aria-hidden className={cn('size-[18px] shrink-0', current && 'text-primary')} />
      <span className={folded ? 'sr-only' : 'min-w-0 flex-1 truncate'}>{item.label}</span>
      {item.badge ? (
        <span
          className={cn(
            'rounded-full bg-sidebar-accent px-2 py-0.5 text-xs font-semibold tabular-nums text-foreground ring-1 ring-sidebar-border',
            folded && 'absolute top-1 right-1 px-1.5 py-0 text-[10px]',
          )}
        >
          {item.badge}
        </span>
      ) : null}
    </Link>
  );
}

function Group({
  group,
  active,
  folded,
  onNavigate,
}: {
  group: NavGroup;
  active: string | undefined;
  folded: boolean;
  onNavigate?: () => void;
}) {
  const text = useStrings().nav;
  const holdsActive = group.items.some((item) => item.href === active) || active === group.foldable?.href;
  const [opened, setOpened] = useState(false);
  const open = !group.foldable || folded || holdsActive || opened;
  const listId = `nav-group-${group.key}`;
  return (
    <li className="flex flex-col gap-0.5">
      {group.label && !folded ? (
        group.foldable ? (
          <div className="mt-3 flex items-center">
            <Link
              href={group.foldable.href}
              onClick={onNavigate}
              aria-current={active === group.foldable.href ? 'page' : undefined}
              className="flex min-h-9 flex-1 items-center rounded-md px-3 text-xs font-semibold text-muted-foreground hover:text-foreground aria-[current=page]:text-foreground"
            >
              {group.label}
            </Link>
            <button
              type="button"
              aria-expanded={open}
              aria-controls={listId}
              disabled={holdsActive}
              onClick={() => setOpened((was) => !was)}
              className="flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
              title={fmt(text.showGroup, { group: group.label })}
            >
              <ChevronDown aria-hidden className={cn('size-4 transition-transform', open && 'rotate-180')} />
              <span className="sr-only">{fmt(text.showGroup, { group: group.label })}</span>
            </button>
          </div>
        ) : (
          <p className="mt-4 px-3 py-1.5 text-xs font-semibold text-muted-foreground">{group.label}</p>
        )
      ) : null}
      {group.label && folded ? <hr className="mx-2 my-2" /> : null}
      <ul id={listId} hidden={!open} className="flex flex-col gap-0.5">
        {group.items.map((item) => (
          <li key={item.href}>
            <ItemLink item={item} current={item.href === active} folded={folded} onNavigate={onNavigate} />
          </li>
        ))}
      </ul>
    </li>
  );
}

/** Brand, the main button, search, the grouped menu and the account block. Used wide, folded and in the phone sheet. */
export function SidebarBody({
  model,
  brand,
  user,
  folded,
  searchable,
  signOut,
  showTheme = true,
  onNavigate,
}: {
  searchable: boolean;
  /** The computer shows the theme switch in the top bar instead. */
  showTheme?: boolean;
  model: NavModel;
  brand: ShellBrand;
  user: ShellUser;
  folded: boolean;
  signOut: () => Promise<void>;
  onNavigate?: () => void;
}) {
  const STRINGS = useStrings();
  const text = STRINGS.nav;
  const pathname = usePathname();
  const everything = [...model.groups.flatMap((g) => g.items), ...(model.primary ? [model.primary] : [])];
  const foldHrefs = model.groups.flatMap((g) => (g.foldable ? [{ href: g.foldable.href }] : []));
  const active = activeHref([...everything, ...foldHrefs], pathname);
  const PrimaryIcon = model.primary ? NAV_ICONS[model.primary.icon] : null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className={cn('flex items-center gap-3 px-1 py-1', folded && 'flex-col px-0')}>
        <BrandMark brand={brand} />
        {folded ? null : (
          <span className="min-w-0 flex-1 truncate text-[15px] font-bold tracking-tight">
            <BrandName brand={brand} />
          </span>
        )}
      </div>

      {model.primary && PrimaryIcon ? (
        <Link
          href={model.primary.href}
          onClick={onNavigate}
          title={folded ? model.primary.label : undefined}
          className={cn(
            'flex min-h-11 items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground shadow-[0_6px_16px_-6px_var(--brand-primary)] transition-[opacity,transform] hover:opacity-95 active:scale-[0.98]',
            folded && 'px-0',
          )}
        >
          <PrimaryIcon aria-hidden className="size-4" />
          <span className={folded ? 'sr-only' : undefined}>{model.primary.label}</span>
        </Link>
      ) : null}

      {searchable ? <SearchButton variant={folded ? 'icon' : 'full'} /> : null}

      <nav aria-label={text.label} className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        <ul className="flex flex-col gap-0.5">
          {model.groups.map((group) => (
            <Group key={group.key} group={group} active={active} folded={folded} onNavigate={onNavigate} />
          ))}
        </ul>
      </nav>

      <div className={cn('flex flex-col gap-1 border-t pt-3', folded && 'items-center')}>
        <div className={cn('flex min-w-0 items-center gap-3 px-1', folded && 'px-0')} title={text.account}>
          <span
            aria-hidden
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground"
          >
            {user.name.slice(0, 1).toUpperCase()}
          </span>
          {folded ? null : (
            <p className="min-w-0 flex-1 text-xs">
              <span className="block truncate text-sm font-medium">{user.name}</span>
              <span className="block truncate text-muted-foreground">{user.detail}</span>
            </p>
          )}
        </div>
        <div className={cn('flex items-center', folded ? 'flex-col' : 'justify-around')}>
          {showTheme ? <ThemeToggle /> : null}
          {user.passwordHref ? (
            <Link
              href={user.passwordHref}
              onClick={onNavigate}
              title={text.changePassword}
              className="flex size-11 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <KeyRound aria-hidden className="size-4" />
              <span className="sr-only">{text.changePassword}</span>
            </Link>
          ) : null}
          <SignOutButton signOut={signOut} folded={folded} />
        </div>
      </div>
    </div>
  );
}

/** Sign out only after the person says yes, so a stray tap does not end the session. */
function SignOutButton({ signOut, folded }: { signOut: () => Promise<void>; folded?: boolean }) {
  const text = useStrings().nav;
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <button
        type="button"
        title={text.signOut}
        disabled={pending}
        onClick={() => setOpen(true)}
        className={cn(
          'flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-lg text-sm text-muted-foreground hover:bg-muted hover:text-foreground',
          !folded && 'px-3',
        )}
      >
        <LogOut aria-hidden className="size-4" />
        <span className={folded ? 'sr-only' : undefined}>{text.signOut}</span>
      </button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={text.signOutConfirmTitle}
        confirm={text.signOutConfirm}
        destructive={false}
        disabled={pending}
        onConfirm={() => startTransition(() => signOut())}
      />
    </>
  );
}

/**
 * The computer's frame, after the company's UI template: the menu on a soft background and the page as a
 * rounded panel beside it, with a slim top bar (fold the menu, search, theme). Folding is remembered in
 * a cookie so the server draws it right the next time.
 */
export function DesktopFrame(props: {
  model: NavModel;
  brand: ShellBrand;
  user: ShellUser;
  initialFolded: boolean;
  searchable: boolean;
  signOut: () => Promise<void>;
  /** The notification bell, at the right of the top bar. */
  bell?: React.ReactNode;
  children: React.ReactNode;
}) {
  const text = useStrings().nav;
  const [folded, setFolded] = useState(props.initialFolded);
  function toggle() {
    const next = !folded;
    setFolded(next);
    document.cookie = `${FOLD_COOKIE}=${next ? 'folded' : 'open'}; path=/; max-age=31536000; samesite=lax`;
  }
  return (
    <div className="flex min-w-0 flex-1 lg:bg-sidebar print:block print:bg-transparent">
      <aside
        className={cn(
          'sticky top-0 hidden h-dvh shrink-0 px-3 py-4 transition-[width] duration-200 motion-reduce:transition-none lg:block print:hidden',
          folded ? 'w-[4.5rem] px-2' : 'w-64',
        )}
      >
        <SidebarBody
          model={props.model}
          brand={props.brand}
          user={props.user}
          folded={folded}
          searchable={false}
          showTheme={false}
          signOut={props.signOut}
        />
      </aside>
      <div className="flex min-w-0 flex-1 flex-col lg:my-2 lg:mr-2 lg:rounded-2xl lg:border lg:border-sidebar-border lg:bg-background lg:shadow-card print:m-0 print:border-0 print:shadow-none">
        <div className="sticky top-0 z-20 hidden h-14 items-center gap-2 rounded-t-2xl border-b bg-background px-4 lg:flex print:hidden">
          <button
            type="button"
            onClick={toggle}
            title={folded ? text.unfold : text.fold}
            className="flex size-9 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {folded ? (
              <PanelLeftOpen aria-hidden className="size-4" />
            ) : (
              <PanelLeftClose aria-hidden className="size-4" />
            )}
            <span className="sr-only">{folded ? text.unfold : text.fold}</span>
          </button>
          <span aria-hidden className="mx-1 h-4 w-px bg-border" />
          {props.searchable ? (
            <div className="w-full max-w-md">
              <SearchButton variant="full" />
            </div>
          ) : null}
          <div className="ml-auto flex items-center gap-1">
            {props.bell}
            <ThemeToggle />
          </div>
        </div>
        {props.children}
      </div>
    </div>
  );
}
