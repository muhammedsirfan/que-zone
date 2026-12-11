import { AppShell } from '@/components/app/shell/app-shell';
import { staffNav } from '@/components/app/shell/nav-model';
import { CommandBar, type CommandLink } from '@/components/app/command-bar';
import { commandSearchAction } from './command-actions';
import { openBellAction, unreadAlertsAction } from './alert-actions';
import { NotificationBell } from '@/components/app/notification-bell';
import { unreadCount } from '@/server/services/alerts';
import { dashboardCounts } from '@/server/services/search';
import { listOpenCallbacks } from '@/server/services/tracking';
import { requireSession } from '@/server/auth/actor';
import { getVocabulary } from '@/server/auth/words';
import { ScanListener } from '@/components/app/scan-listener';
import { VocabularyProvider } from '@/components/app/vocabulary';
import { getBranding } from '@/server/services/tenancy';
import type { Metadata } from 'next';
import { tryGetActorContext } from '@/server/auth/actor';
import { signOut } from '../(public)/login/actions';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { getStrings } from '@/server/auth/words';
import { getEntitlements } from '@/server/services/billing';
import { can, scopeOf } from '@/shared/permissions/can';

/** The business's logo is the browser tab icon too. */
export async function generateMetadata(): Promise<Metadata> {
  const actor = await tryGetActorContext();
  if (!actor) return {};
  const brand = await getBranding(actor.businessId);
  return brand.logoUrl ? { icons: { icon: brand.logoUrl } } : {};
}

export default async function StaffLayout({ children }: LayoutProps<'/'>) {
  const { actor, member, roleNames } = await requireSession();
  const brand = await getBranding(actor.businessId);
  const vocabulary = await getVocabulary();
  const theme = `:root { --brand-primary: ${brand.color}; }`;
  const STRINGS = await getStrings();
  const billing = await getEntitlements(actor.businessId);
  if (billing.managed && billing.status === 'suspended') {
    // A suspended workspace cannot be used; the customer pages stay open (spec §7).
    return (
      <main className="mx-auto flex max-w-lg flex-1 flex-col justify-center gap-4 p-6">
        <h1 className="text-2xl font-semibold">{STRINGS.billing.suspendedTitle}</h1>
        <p className="text-muted-foreground">{STRINGS.billing.suspendedBody}</p>
        <form action={signOut}>
          <Button type="submit" variant="outline">
            {STRINGS.nav.signOut}
          </Button>
        </form>
      </main>
    );
  }
  const warnings = can(actor, 'billing.read') ? billing.warnings.filter((w) => w !== 'inactive') : [];
  const [counts, callbacks, unread] = await Promise.all([
    scopeOf(actor, 'ticket.read') && scopeOf(actor, 'dashboard.view') ? dashboardCounts(actor) : null,
    can(actor, 'callback.manage') ? listOpenCallbacks(actor) : [],
    scopeOf(actor, 'ticket.read') ? unreadCount(actor) : null,
  ]);
  const model = staffNav(actor, STRINGS, {
    openTickets: counts?.stages.reduce((sum, stage) => sum + stage.count, 0),
    callbacks: callbacks.length,
  });
  // The command bar offers the same places; "new" and "scan" are actions.
  const isAction = (href: string) => href === '/tickets/new' || href === '/scan';
  const places = model.groups.flatMap((g) => g.items);
  const commandPages: CommandLink[] = places
    .filter((item) => !isAction(item.href))
    .map(({ href, label }) => ({ href, label }));
  const commandActions: CommandLink[] = [...(model.primary ? [model.primary] : []), ...places]
    .filter((item) => isAction(item.href))
    .map(({ href, label }) => ({ href, label }));

  return (
    <VocabularyProvider vocabulary={vocabulary}>
      {/* The business's colour for the whole app, dialogs included. `getBranding` only returns a checked
          #rrggbb value. */}
      <style>{theme}</style>
      <ScanListener />
      <AppShell
        model={model}
        brand={{ name: brand.name, logoUrl: brand.logoUrl }}
        user={{ name: member.displayName, detail: roleNames.join(', '), passwordHref: '/account/password' }}
        signOut={signOut}
        bell={
          unread === null ? null : (
            <NotificationBell
              initialUnread={unread}
              open={openBellAction}
              poll={unreadAlertsAction}
              showRequests={can(actor, 'callback.manage')}
            />
          )
        }
        tools={<CommandBar pages={commandPages} actions={commandActions} search={commandSearchAction} />}
        banner={
          warnings.length > 0 ? (
            <p
              role="status"
              className="mb-4 rounded-lg border border-warning bg-warning-surface px-4 py-3 text-sm print:hidden"
            >
              {STRINGS.billing.warnings[warnings[0]!]}{' '}
              <Link href="/admin/billing" className="font-medium underline">
                {STRINGS.billing.see}
              </Link>
            </p>
          ) : null
        }
      >
        {children}
      </AppShell>
    </VocabularyProvider>
  );
}
