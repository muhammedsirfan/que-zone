import { LogOut, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { STRINGS } from '@/shared/strings/en';
import { Button } from '@/components/ui/button';
import { signOut } from '../(public)/login/actions';

export default async function PlatformLayout({ children }: LayoutProps<'/platform'>) {
  const { email } = await requirePlatformAdmin();
  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b bg-card shadow-sm">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-4 py-3 lg:px-8">
          <p className="flex items-center gap-3">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <ShieldCheck aria-hidden className="size-5" />
            </span>
            <span className="font-semibold">{STRINGS.platform.title}</span>
          </p>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-muted-foreground sm:block">{email}</span>
            <form action={signOut}>
              <Button type="submit" variant="outline" className="gap-2">
                <LogOut aria-hidden className="size-4" />
                {STRINGS.nav.signOut}
              </Button>
            </form>
          </div>
        </div>
        <nav
          aria-label={STRINGS.platform.title}
          className="mx-auto flex w-full max-w-5xl gap-1 px-4 text-sm lg:px-8"
        >
          <Link
            href="/platform"
            className="inline-flex min-h-11 items-center px-3 font-medium hover:text-primary"
          >
            {STRINGS.platform.nav.companies}
          </Link>
          <Link
            href="/platform/business-types"
            className="inline-flex min-h-11 items-center px-3 font-medium hover:text-primary"
          >
            {STRINGS.platform.nav.types}
          </Link>
          <Link
            href="/platform/plans"
            className="inline-flex min-h-11 items-center px-3 font-medium hover:text-primary"
          >
            {STRINGS.platform.nav.plans}
          </Link>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 p-4 pb-12 lg:p-8">{children}</main>
    </div>
  );
}
