import { AppShell } from '@/components/app/shell/app-shell';
import { platformNav } from '@/components/app/shell/nav-model';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { getNavCounts } from '@/server/services/platform';
import { DEFAULT_STRINGS as STRINGS } from '@/shared/strings/en';
import { signOut } from '../(public)/login/actions';

/** The platform owner's own colour, so the portal never looks like one of the companies. */
const THEME = ':root { --brand-primary: #2563eb; }';

export default async function PlatformLayout({ children }: LayoutProps<'/platform'>) {
  const { email, context } = await requirePlatformAdmin();
  const counts = await getNavCounts(context);
  return (
    <>
      <style>{THEME}</style>
      <AppShell
        model={platformNav(STRINGS, counts)}
        brand={{ name: STRINGS.platform.title, logoUrl: null, mark: 'shield' }}
        user={{ name: email, detail: STRINGS.platform.owner }}
        signOut={signOut}
      >
        {children}
      </AppShell>
    </>
  );
}
