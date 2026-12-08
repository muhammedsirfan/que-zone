import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { scopeOf, type PermissionSubject } from '@/shared/permissions/can';
import { STRINGS } from '@/shared/strings/en';

/** Navigation is built from permissions only. scopeOf (not can) so that "assigned" users see list pages. */
export function AppHeader({
  subject,
  signOut,
}: {
  subject: PermissionSubject;
  signOut: () => Promise<void>;
}) {
  return (
    <header className="border-b">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-4 p-4">
        <nav className="flex items-center gap-4">
          <span className="font-semibold">{STRINGS.app.name}</span>
          {scopeOf(subject, 'dashboard.view') ? (
            <Link href="/dashboard" className="text-sm underline-offset-4 hover:underline">
              {STRINGS.nav.dashboard}
            </Link>
          ) : null}
        </nav>
        <form action={signOut}>
          <Button type="submit" variant="outline" className="h-11">
            {STRINGS.nav.signOut}
          </Button>
        </form>
      </div>
    </header>
  );
}
