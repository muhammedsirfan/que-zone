'use client';

import { Search } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useStrings } from '@/components/app/vocabulary';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import type { ActionResult } from '@/server/lib/action-result';
import type { QuickResult } from '@/server/services/search';
import { parseScan, scanTarget } from '@/shared/scan/parse';
import { fmt } from '@/shared/strings/en';

export interface CommandLink {
  href: string;
  label: string;
}

interface Option {
  id: string;
  href: string;
  label: string;
  group: 'scan' | 'tickets' | 'customers' | 'pages' | 'actions';
}

const EMPTY: QuickResult = { tickets: [], customers: [] };

/**
 * Ctrl/⌘ K anywhere in the staff app (Q125): find a ticket by number, phone or serial, a customer by name,
 * or go to a page. A combobox with a list box, driven by the arrow keys, Enter and Esc.
 */
export function CommandBar({
  pages,
  actions,
  search,
}: {
  pages: CommandLink[];
  actions: CommandLink[];
  /** A server action, passed in by the staff header. */
  search: (q: string) => Promise<ActionResult<QuickResult>>;
}) {
  const STRINGS = useStrings();
  const text = STRINGS.command;
  const router = useRouter();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<QuickResult>(EMPTY);
  const [searching, setSearching] = useState(false);
  const [active, setActive] = useState(0);
  const asked = useRef(0);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((was) => !was);
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Searches a moment after typing stops; an older answer that arrives late is dropped.
  function change(value: string) {
    setQ(value);
    setActive(0);
    clearTimeout(timer.current);
    const words = value.trim();
    const ask = ++asked.current;
    if (words.length < 2 || words.includes('/s/')) {
      setFound(EMPTY);
      setSearching(false);
      return;
    }
    setSearching(true);
    timer.current = setTimeout(async () => {
      const result = await search(words);
      if (ask !== asked.current) return;
      setFound(result.ok ? result.data : EMPTY);
      setSearching(false);
      setActive(0);
    }, 250);
  }

  const options = useMemo<Option[]>(() => {
    const words = q.trim().toLowerCase();
    const list: Option[] = [];
    const scan = words.includes('/s/') ? parseScan(q) : null;
    if (scan?.kind === 'tag') {
      list.push({ id: 'scan', href: scanTarget(scan), label: STRINGS.nav.scan, group: 'scan' });
    }
    for (const t of found.tickets) {
      list.push({
        id: `t-${t.id}`,
        href: `/tickets/${t.id}`,
        label: `${fmt(text.ticketLine, { number: t.ticketNumber, customer: t.customerName ?? '' })} · ${t.stageName}`,
        group: 'tickets',
      });
    }
    for (const c of found.customers) {
      list.push({ id: `c-${c.id}`, href: `/customers/${c.id}`, label: c.fullName, group: 'customers' });
    }
    const matches = (link: CommandLink) => !words || link.label.toLowerCase().includes(words);
    actions.filter(matches).forEach((link) => list.push({ id: `a-${link.href}`, ...link, group: 'actions' }));
    pages.filter(matches).forEach((link) => list.push({ id: `p-${link.href}`, ...link, group: 'pages' }));
    return list;
  }, [q, found, pages, actions, text.ticketLine, STRINGS.nav.scan]);

  function go(option: Option | undefined) {
    if (!option) return;
    setOpen(false);
    change('');
    router.push(option.href);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActive((n) => Math.min(n + 1, options.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((n) => Math.max(n - 1, 0));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      go(current);
    }
  }

  const groups: { key: Option['group']; title: string }[] = [
    { key: 'scan', title: STRINGS.nav.scan },
    { key: 'tickets', title: text.tickets },
    { key: 'customers', title: text.customers },
    { key: 'actions', title: text.actions },
    { key: 'pages', title: text.pages },
  ];
  const optionId = (option: Option) => `${listId}-${option.id}`;
  const current = options[Math.min(active, options.length - 1)];

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex size-11 items-center justify-center gap-2 rounded-lg text-sm text-muted-foreground hover:bg-muted hover:text-foreground lg:h-11 lg:w-full lg:justify-start lg:border lg:px-3"
      >
        <Search aria-hidden className="size-4 shrink-0" />
        <span className="sr-only lg:not-sr-only lg:flex-1 lg:text-left">{text.open}</span>
        <kbd aria-hidden className="hidden rounded border px-1.5 text-xs lg:inline">
          {text.shortcut}
        </kbd>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="top-[10%] translate-y-0 gap-0 p-0 sm:max-w-xl" showCloseButton={false}>
          <DialogTitle className="sr-only">{text.title}</DialogTitle>
          <DialogDescription className="sr-only">{text.hint}</DialogDescription>
          <div className="flex items-center gap-2 border-b px-3">
            <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <input
              role="combobox"
              aria-expanded={options.length > 0}
              aria-controls={listId}
              aria-activedescendant={current ? optionId(current) : undefined}
              aria-autocomplete="list"
              aria-label={text.placeholder}
              placeholder={text.placeholder}
              autoComplete="off"
              spellCheck={false}
              value={q}
              onChange={(event) => change(event.target.value)}
              onKeyDown={onKeyDown}
              className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none"
            />
          </div>
          <div
            id={listId}
            role="listbox"
            aria-label={text.title}
            className="max-h-[60dvh] overflow-y-auto p-2"
          >
            {groups.map((group) => {
              const items = options.filter((o) => o.group === group.key);
              if (items.length === 0) return null;
              return (
                <div key={group.key} role="group" aria-label={group.title} className="mb-2">
                  <p aria-hidden className="px-2 py-1 text-xs font-medium text-muted-foreground">
                    {group.title}
                  </p>
                  {items.map((option) => {
                    const selected = option === current;
                    return (
                      <div
                        key={option.id}
                        id={optionId(option)}
                        role="option"
                        aria-selected={selected}
                        onMouseEnter={() => setActive(options.indexOf(option))}
                        onClick={() => go(option)}
                        className="flex min-h-11 cursor-pointer items-center rounded-md px-2 text-sm aria-selected:bg-muted"
                      >
                        <span className="truncate">{option.label}</span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
          <p role="status" className="border-t px-3 py-2 text-xs text-muted-foreground">
            {searching ? text.searching : options.length === 0 ? text.none : text.hint}
          </p>
        </DialogContent>
      </Dialog>
    </>
  );
}
