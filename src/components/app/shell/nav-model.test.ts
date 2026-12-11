import { describe, expect, it } from 'vitest';
import { DEFAULT_ROLE_PERMISSIONS, type DefaultRoleKey } from '@/server/services/tenancy';
import { DEFAULT_STRINGS } from '@/shared/strings/en';
import { activeHref, badge, platformNav, staffNav } from './nav-model';

const subject = (role: DefaultRoleKey) => ({ userId: 'u1', permissions: DEFAULT_ROLE_PERMISSIONS[role] });
const model = (role: DefaultRoleKey, counts = {}) => staffNav(subject(role), DEFAULT_STRINGS, counts);
const hrefs = (items: { href: string }[]) => items.map((i) => i.href);

describe('staffNav', () => {
  it('gives an admin every group, the new-ticket button and a manager-style bottom bar', () => {
    const nav = model('admin');
    expect(nav.groups.map((g) => g.key)).toEqual(['work', 'customers', 'insights', 'settings']);
    const settings = nav.groups.find((g) => g.key === 'settings')!;
    expect(hrefs(settings.items)).toContain('/admin/steps');
    expect(hrefs(settings.items)).not.toContain('/reports');
    expect(settings.foldable).toEqual({ href: '/admin' });
    expect(nav.primary?.href).toBe('/tickets/new');
    expect(hrefs(nav.bottom)).toEqual(['/dashboard', '/tickets', '/reports', '/tickets/new']);
  });

  it('gives reception the front-desk bottom bar and no insights', () => {
    const nav = model('reception');
    expect(nav.groups.map((g) => g.key)).not.toContain('insights');
    expect(hrefs(nav.bottom)).toEqual(['/dashboard', '/tickets/new', '/scan', '/tickets']);
  });

  it('shows a technician only what they may open, with no empty group', () => {
    const nav = model('technician');
    expect(nav.groups.map((g) => g.key)).toEqual(['work']);
    expect(nav.primary).toBeUndefined();
    expect(hrefs(nav.bottom)).toEqual(['/dashboard', '/scan', '/tickets']);
    expect(nav.groups.every((g) => g.items.length > 0)).toBe(true);
  });

  it('puts counts on Tickets and Callbacks, and hides a zero', () => {
    const work = model('admin', { openTickets: 28, callbacks: 0 }).groups[0]!;
    expect(work.items.find((i) => i.href === '/tickets')?.badge).toBe('28');
    expect(work.items.find((i) => i.href === '/callbacks')?.badge).toBeUndefined();
  });
});

describe('platformNav', () => {
  it('lists the platform pages in three groups, with counts as badges', () => {
    const nav = platformNav(DEFAULT_STRINGS, { companies: 7, invoicesDue: 0 });
    expect(nav.groups.map((g) => hrefs(g.items))).toEqual([
      ['/platform', '/platform/companies', '/platform/billing', '/platform/voice'],
      ['/platform/plans', '/platform/business-types'],
      ['/platform/activity', '/platform/system'],
    ]);
    expect(nav.primary).toBeUndefined();
    expect(hrefs(nav.bottom)).toContain('/platform/new');
    const items = nav.groups.flatMap((g) => g.items);
    expect(items.find((i) => i.href === '/platform/companies')?.badge).toBe('7');
    // Nothing due shows no badge at all.
    expect(items.find((i) => i.href === '/platform/billing')?.badge).toBeUndefined();
    expect(activeHref(items, '/platform/companies/abc')).toBe('/platform/companies');
  });
});

describe('activeHref', () => {
  const nav = model('admin');
  const items = [...nav.groups.flatMap((g) => g.items), nav.primary!];
  it('picks the most specific match', () => {
    expect(activeHref(items, '/tickets/new')).toBe('/tickets/new');
    expect(activeHref(items, '/tickets/abc')).toBe('/tickets');
    expect(activeHref(items, '/admin/steps/x')).toBe('/admin/steps');
    expect(activeHref(items, '/nowhere')).toBeUndefined();
  });
});

describe('badge', () => {
  it('hides zero and caps at 99+', () => {
    expect(badge(0)).toBeUndefined();
    expect(badge(undefined)).toBeUndefined();
    expect(badge(7)).toBe('7');
    expect(badge(140)).toBe('99+');
  });
});
