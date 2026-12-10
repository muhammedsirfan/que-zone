import type { Metadata, Viewport } from 'next';
import { Manrope } from 'next/font/google';
import { connection } from 'next/server';
import { ServiceWorker } from '@/components/app/service-worker';
import { ThemeProvider } from '@/components/app/theme-provider';
import { Toaster } from '@/components/ui/sonner';
import { getNonce } from '@/server/security/nonce';
import { STRINGS } from '@/shared/strings/en';
import './globals.css';

/** The product typeface (M35): rounded, open shapes that sit well with the Cue Zone mark; self-hosted by next/font. */
const manrope = Manrope({ subsets: ['latin'], variable: '--font-manrope', display: 'swap' });

export const metadata: Metadata = {
  title: { default: STRINGS.app.name, template: `%s · ${STRINGS.app.name}` },
  description: STRINGS.app.description,
  robots: { index: false, follow: false },
  icons: { apple: '/brand/apple-touch-icon.png' },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1, themeColor: '#0a7d5a' };

export default async function RootLayout({ children }: LayoutProps<'/'>) {
  // Every page is built per request, so its scripts carry that request's nonce (see src/proxy.ts).
  await connection();
  const nonce = await getNonce();
  return (
    // next-themes sets the `dark` class before React loads, so the server and client markup differ there.
    <html lang="en" className={`${manrope.variable} h-full antialiased`} suppressHydrationWarning>
      <body className="flex min-h-full flex-col">
        <ThemeProvider nonce={nonce}>
          {children}
          <Toaster richColors closeButton position="top-center" />
        </ThemeProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
