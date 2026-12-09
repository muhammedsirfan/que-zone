'use client';

import { Printer } from 'lucide-react';
import { useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';

export function PrintButton() {
  const STRINGS = useStrings();
  return (
    <Button type="button" className="h-11 gap-2" onClick={() => window.print()}>
      <Printer aria-hidden className="size-4" />
      {STRINGS.labels.printNow}
    </Button>
  );
}
