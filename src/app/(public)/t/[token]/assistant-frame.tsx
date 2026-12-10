import Image from 'next/image';
import type { ReactNode } from 'react';
import { Panel } from '@/components/app/panel';
import type { TrackingView } from '@/server/services/tracking';

/** The company header used by the chat and call pages, in the company's colour like the tracking page. */
export function AssistantFrame({
  business,
  children,
}: {
  business: TrackingView['business'];
  children: ReactNode;
}) {
  const theme = `:root { --brand-primary: ${business.color}; }`;
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 sm:p-6 lg:py-10">
      <style>{theme}</style>
      <header className="flex items-center gap-3 border-b-4 pb-3" style={{ borderColor: business.color }}>
        {business.logoUrl ? (
          <Image src={business.logoUrl} alt="" width={48} height={48} unoptimized className="rounded-lg" />
        ) : null}
        <p className="text-xl font-semibold">{business.name}</p>
      </header>
      {children}
    </main>
  );
}

/** A plain message panel with a link back to the tracking page. */
export function NoticePanel({
  title,
  body,
  back,
}: {
  title: string;
  body: string;
  back?: { href: string; label: string };
}) {
  return (
    <Panel>
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-muted-foreground">{body}</p>
      {back ? (
        <a href={back.href} className="mt-4 inline-flex min-h-11 items-center underline">
          {back.label}
        </a>
      ) : null}
    </Panel>
  );
}
