import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Panel } from '@/components/app/panel';
import { buttonVariants } from '@/components/ui/button';
import { tryGetActorContext } from '@/server/auth/actor';
import { getStrings } from '@/server/auth/words';
import { resolveScan } from '@/server/services/qr';
import { DEFAULT_STRINGS } from '@/shared/strings/en';

export const metadata: Metadata = { title: DEFAULT_STRINGS.scan.title, robots: { index: false } };

const TOKEN = /^[A-Za-z0-9_-]{39}$/;

/**
 * A scanned sticker (spec §3, §5.2). Staff only: signed-out visitors go to sign-in and come back here.
 * Outside the staff layout, which would send them to sign-in without the way back.
 */
export default async function ScanTagPage({ params }: PageProps<'/s/[token]'>) {
  const { token } = await params;
  const actor = await tryGetActorContext();
  if (!actor) redirect(TOKEN.test(token) ? `/login?next=/s/${token}` : '/login');

  const found = await resolveScan(actor, token);
  if (found) redirect(`/tickets/${found.ticketId}`);

  const STRINGS = await getStrings();
  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-4 p-4">
      <Panel>
        <h1 className="text-xl font-semibold">{STRINGS.scan.notHereTitle}</h1>
        <p className="mt-2 text-muted-foreground">{STRINGS.scan.notHereBody}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/scan" className={buttonVariants({ className: 'h-11' })}>
            {STRINGS.scan.again}
          </Link>
          <Link href="/dashboard" className={buttonVariants({ variant: 'outline', className: 'h-11' })}>
            {STRINGS.nav.dashboard}
          </Link>
        </div>
      </Panel>
    </main>
  );
}
