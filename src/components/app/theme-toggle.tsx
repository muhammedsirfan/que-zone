'use client';

import { Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button';
import { useStrings } from './vocabulary';

const ORDER = ['light', 'dark', 'system'] as const;
type Choice = (typeof ORDER)[number];
const ICONS = { light: Sun, dark: Moon, system: Monitor } as const;

/** One button that steps through light, dark and the device's setting. */
export function ThemeToggle() {
  const text = useStrings().nav;
  const { theme, setTheme } = useTheme();
  // The stored choice is only known in the browser; render the neutral icon on the server.
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const current: Choice = mounted && ORDER.includes(theme as Choice) ? (theme as Choice) : 'system';
  const next = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length]!;
  const Icon = ICONS[current];
  const label = `${text.theme}: ${text.themes[current]}`;
  return (
    <Button
      type="button"
      variant="ghost"
      className="size-11 text-muted-foreground hover:text-foreground"
      title={label}
      onClick={() => setTheme(next)}
    >
      <Icon aria-hidden className="size-4" />
      <span className="sr-only">{label}</span>
    </Button>
  );
}
