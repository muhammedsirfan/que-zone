import { AppHeader } from '@/components/app/app-header';
import { requireSession } from '@/server/auth/actor';
import { getVocabulary } from '@/server/auth/words';
import { ScanListener } from '@/components/app/scan-listener';
import { VocabularyProvider } from '@/components/app/vocabulary';
import { getBranding } from '@/server/services/tenancy';
import type { Metadata } from 'next';
import { tryGetActorContext } from '@/server/auth/actor';
import { signOut } from '../(public)/login/actions';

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
          <VocabularyProvider vocabulary={vocabulary}>{children}</VocabularyProvider>
        </div>
      </main>
    </div>
  );
}
