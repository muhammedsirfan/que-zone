'use client';

import { ThemeProvider as NextThemes } from 'next-themes';

/**
 * The theme script only has to run from the server's HTML, before the first paint. When React draws the
 * provider again in the browser (fast refresh, recovering from an error) a plain script there would make
 * React 19 warn, so the browser copy is marked as data. next-themes already lets the attribute differ.
 */
const scriptProps = { type: typeof window === 'undefined' ? 'text/javascript' : 'application/json' };

/** Light, dark or the device's choice, stored in the browser. */
export function ThemeProvider({ nonce, children }: { nonce?: string; children: React.ReactNode }) {
  return (
    <NextThemes
      attribute="class"
      defaultTheme="system"
      enableSystem
      disableTransitionOnChange
      nonce={nonce}
      scriptProps={scriptProps}
    >
      {children}
    </NextThemes>
  );
}
