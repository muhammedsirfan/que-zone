'use client';

import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { BurstDetector } from '@/shared/scan/burst';
import { parseScan, scanTarget } from '@/shared/scan/parse';

/** True when the keys are going into something the person is typing in. */
function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * A USB scanner on any staff page: a sticker scanned while nothing is being typed in opens its ticket
 * (spec §9 Scan). Typing in a field is left alone, and `/scan` has its own input.
 */
export function ScanListener() {
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (pathname === '/scan') return;
    const detector = new BurstDetector();
    function onKey(event: KeyboardEvent) {
      if (event.ctrlKey || event.metaKey || event.altKey || typing(event.target)) {
        detector.reset();
        return;
      }
      const scanned = detector.push({ key: event.key, time: event.timeStamp });
      const result = scanned ? parseScan(scanned) : null;
      if (result?.kind === 'tag') {
        event.preventDefault();
        router.push(scanTarget(result));
      }
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [pathname, router]);

  return null;
}
