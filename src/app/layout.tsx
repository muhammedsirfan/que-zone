import type { Metadata, Viewport } from 'next';
import { connection } from 'next/server';
import { ServiceWorker } from '@/components/app/service-worker';
import { STRINGS } from '@/shared/strings/en';
import './globals.css';

export const metadata: Metadata = {
  title: { default: STRINGS.app.name, template: `%s · ${STRINGS.app.name}` },
  description: STRINGS.app.description,
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#1d4ed8' };

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  // Every page is built per request, so its scripts carry that request's nonce (see src/proxy.ts).
  await connection();
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
