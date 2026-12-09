'use client';

import { useEffect } from 'react';

/** Production only: a stored copy would get in the way during development. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    // The app works without it, so a refusal (private browsing, plain http) is ignored.
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }, []);
  return null;
}
