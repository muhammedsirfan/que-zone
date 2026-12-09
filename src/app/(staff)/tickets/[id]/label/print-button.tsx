'use client';

import { Printer } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { STRINGS } from '@/shared/strings/en';

export function PrintButton() {
  return (
    <Button type="button" className="h-11 gap-2" onClick={() => window.print()}>
      <Printer aria-hidden className="size-4" />
      {STRINGS.labels.printNow}
    </Button>
  );
}
