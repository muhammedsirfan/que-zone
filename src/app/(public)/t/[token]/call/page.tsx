import type { Metadata } from 'next';
import { Panel } from '@/components/app/panel';
import { getView } from '@/server/services/tracking';
import { DEFAULT_VOCABULARY, fill, fillDeep } from '@/shared/domain/vocabulary';
import { STRINGS } from '@/shared/strings/en';

export const metadata: Metadata = {
  title: STRINGS.voice.webCallTitle,
  robots: { index: false },
};
export const dynamic = 'force-dynamic';

/**
 * The web-call placeholder (spec §8, Q116). A real provider's `createWebSession` will open the call here;
 * the built-in simulator has none, so the page says calls in the browser are coming.
 */
export default async function WebCallPage({ params }: PageProps<'/t/[token]/call'>) {
  const { token } = await params;
  const status = await getView(token);
  const invalid = fillDeep(STRINGS.publicStatus, DEFAULT_VOCABULARY);
  if (!status?.ticket) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
        <Panel>
          <h1 className="text-xl font-semibold">{invalid.invalidTitle}</h1>
          <p className="mt-2 text-muted-foreground">{invalid.invalidBody}</p>
        </Panel>
      </main>
    );
  }
  const { business, vocabulary } = status;
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 p-4">
      <header className="border-b-4 pb-3" style={{ borderColor: business.color }}>
        <p className="text-xl font-semibold">{business.name}</p>
      </header>
      <Panel>
        <h1 className="text-xl font-semibold">{STRINGS.voice.webCallTitle}</h1>
        <p className="mt-2 text-muted-foreground">{STRINGS.voice.webCallBody}</p>
        <a href={`/t/${token}`} className="mt-4 inline-flex min-h-11 items-center underline">
          {fill(STRINGS.voice.webCallBack, vocabulary)}
        </a>
      </Panel>
    </main>
  );
}
