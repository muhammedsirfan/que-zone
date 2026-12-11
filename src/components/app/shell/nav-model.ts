import { adminPages } from '@/components/app/admin-pages';
import { can, scopeOf, type PermissionSubject } from '@/shared/permissions/can';
import type { DEFAULT_STRINGS } from '@/shared/strings/en';

/** Every menu icon, by name, so the model stays plain data that a server can hand to the browser. */
export type NavIcon =
  | 'home'
  | 'tickets'
  | 'new'
  | 'scan'
  | 'callbacks'
  | 'customers'
  | 'reports'
  | 'activity'
  | 'settings'
  | 'users'
  | 'billing'
  | 'steps'
  | 'serviceTypes'
  | 'fields'
  | 'labels'
  | 'voice'
  | 'welcome'
  | 'companies'
  | 'plans'
  | 'types'
  | 'system';

export interface NavItem {
  href: string;
  label: string;
  icon: NavIcon;
  badge?: string;
}

export interface NavGroup {
  key: string;
  /** No heading for the first, everyday group. */
  label: string | null;
  items: NavItem[];
  /** A group that folds away; its heading links to an overview page. */
  foldable?: { href: string };
}

export interface NavModel {
  groups: NavGroup[];
  /** The big button above the menu. */
  primary?: NavItem;
  /** At most four items for the phone's bottom bar; "More" opens the rest. */
  bottom: NavItem[];
}

type Text = Pick<typeof DEFAULT_STRINGS, 'nav' | 'platform'>;

export function badge(n: number | undefined): string | undefined {
  if (!n) return undefined;
  return n > 99 ? '99+' : String(n);
}

/** The most specific item wins, so "/tickets/new" does not also light up "Tickets". */
export function activeHref(items: { href: string }[], pathname: string): string | undefined {
  return items
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

const groupsWithItems = (groups: NavGroup[]) => groups.filter((group) => group.items.length > 0);

/**
 * The staff menu, built only from what this person may do (never from role names). The bottom bar picks
 * the four places this kind of work needs most: the front desk takes things in, a technician works on
 * their own jobs, a manager watches the shop.
 */
export function staffNav(
  subject: PermissionSubject,
  text: Text,
  counts: { openTickets?: number; callbacks?: number },
): NavModel {
  const t = text.nav;
  const reads = !!scopeOf(subject, 'ticket.read');
  const settings = adminPages(subject);
  const inMenu = new Set(['/reports', '/callbacks', '/admin/audit']);

  const home: NavItem = { href: '/dashboard', label: t.dashboard, icon: 'home' };
  const tickets: NavItem = {
    href: '/tickets',
    label: t.tickets,
    icon: 'tickets',
    badge: badge(counts.openTickets),
  };
  const scan: NavItem = { href: '/scan', label: t.scan, icon: 'scan' };
  const create: NavItem = { href: '/tickets/new', label: t.newTicket, icon: 'new' };
  const customers: NavItem = { href: '/customers', label: t.customers, icon: 'customers' };
  const reports: NavItem = { href: '/reports', label: t.reports, icon: 'reports' };

  const work: NavItem[] = [
    ...(scopeOf(subject, 'dashboard.view') ? [home] : []),
    ...(reads ? [tickets, scan] : []),
    ...(can(subject, 'callback.manage')
      ? [
          {
            href: '/callbacks',
            label: t.callbacks,
            icon: 'callbacks' as const,
            badge: badge(counts.callbacks),
          },
        ]
      : []),
  ];
  const seesCustomers = scopeOf(subject, 'customer.read') === 'all';
  const groups = groupsWithItems([
    { key: 'work', label: null, items: work },
    { key: 'customers', label: t.groups.customers, items: seesCustomers ? [customers] : [] },
    {
      key: 'insights',
      label: t.groups.insights,
      items: [
        ...(can(subject, 'report.read') ? [reports] : []),
        ...(can(subject, 'audit.read')
          ? [{ href: '/admin/audit', label: t.activity, icon: 'activity' as const }]
          : []),
      ],
    },
    {
      key: 'settings',
      label: t.groups.settings,
      foldable: { href: '/admin' },
      items: settings
        .filter((page) => !inMenu.has(page.href))
        .map((page) => ({ href: page.href, label: page.title, icon: page.icon })),
    },
  ]);

  const creates = can(subject, 'ticket.create');
  const allowed = new Set(groups.flatMap((g) => g.items.map((i) => i.href)));
  if (creates) allowed.add(create.href);
  const pick = (...items: NavItem[]) => items.filter((item) => allowed.has(item.href)).slice(0, 4);
  const bottom =
    creates && !can(subject, 'report.read')
      ? pick(home, create, scan, tickets)
      : scopeOf(subject, 'ticket.read') === 'assigned'
        ? pick(home, scan, tickets, customers)
        : can(subject, 'report.read')
          ? pick(home, tickets, reports, create)
          : groups.flatMap((g) => g.items).slice(0, 4);

  return { groups, primary: creates ? create : undefined, bottom };
}

/** The platform owner's menu. */
export function platformNav(text: Text, counts: { companies?: number; invoicesDue?: number } = {}): NavModel {
  const t = text.platform.nav;
  const dashboard: NavItem = { href: '/platform', label: t.companies, icon: 'home' };
  const companies: NavItem = {
    href: '/platform/companies',
    label: t.list,
    icon: 'companies',
    badge: badge(counts.companies),
  };
  const create: NavItem = { href: '/platform/new', label: t.newCompany, icon: 'new' };
  const billing: NavItem = {
    href: '/platform/billing',
    label: t.billing,
    icon: 'billing',
    badge: badge(counts.invoicesDue),
  };
  const voice: NavItem = { href: '/platform/voice', label: t.voice, icon: 'voice' };
  const plans: NavItem = { href: '/platform/plans', label: t.plans, icon: 'plans' };
  const types: NavItem = { href: '/platform/business-types', label: t.types, icon: 'types' };
  const activity: NavItem = { href: '/platform/activity', label: t.activity, icon: 'activity' };
  const system: NavItem = { href: '/platform/system', label: t.system, icon: 'system' };
  return {
    groups: [
      { key: 'main', label: null, items: [dashboard, companies, billing, voice] },
      { key: 'catalogue', label: text.nav.groups.catalogue, items: [plans, types] },
      { key: 'system', label: text.nav.groups.system, items: [activity, system] },
    ],
    // The dashboard and Companies headers carry "New company": the sidebar does not repeat it.
    bottom: [dashboard, companies, billing, create],
  };
}

/** Remembers a folded sidebar, so the server draws it right on the next visit. */
export const FOLD_COOKIE = 'qz-sidebar';
