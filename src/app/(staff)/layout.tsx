import { AppHeader } from '@/components/app/app-header';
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
import { can } from '@/shared/permissions/can';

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
  return (
    <div className="flex flex-1 flex-col lg:flex-row print:block">
      {/* The business's colour for the whole app, dialogs included. `getBranding` only returns a checked
          #rrggbb value. */}
      <style>{theme}</style>
      <ScanListener />
      <AppHeader
        subject={{ userId: actor.userId, permissions: actor.permissions }}
        brand={{ name: brand.name, logoUrl: brand.logoUrl }}
        userName={member.displayName}
        roleNames={roleNames}
        signOut={signOut}
      />
      {/* The bottom padding keeps content clear of the phone tab bar. */}
      <main className="min-w-0 flex-1 p-4 pb-24 lg:p-8">
        <div className="mx-auto w-full max-w-[1800px]">
          {warnings.length > 0 ? (
            <p
              role="status"
              className="mb-4 rounded-lg border border-warning bg-warning-surface px-4 py-3 text-sm print:hidden"
            >
              {STRINGS.billing.warnings[warnings[0]!]}{' '}
              <Link href="/admin/billing" className="font-medium underline">
                {STRINGS.billing.see}
              </Link>
            </p>
          ) : null}
          <VocabularyProvider vocabulary={vocabulary}>{children}</VocabularyProvider>
        </div>
      </main>
    </div>
  );
}
