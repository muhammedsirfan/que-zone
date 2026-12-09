'use client';

import { ThemeProvider as NextThemes } from 'next-themes';

/** Light, dark or the device's choice, stored in the browser. */
export function ThemeProvider({ nonce, children }: { nonce?: string; children: React.ReactNode }) {
  return (
    <NextThemes attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange nonce={nonce}>
      {children}
    </NextThemes>
  );
}
