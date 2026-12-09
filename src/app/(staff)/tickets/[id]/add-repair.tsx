'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { useStrings } from '@/components/app/vocabulary';
import { RepairForm } from './record-forms';

/** Once some work is written down, the form stays out of the way until asked for. */
export function AddRepair({ ticketId }: { ticketId: string }) {
  const STRINGS = useStrings();
  const [open, setOpen] = useState(false);
  return open ? (
    <RepairForm target={{ ticketId }} onSaved={() => setOpen(false)} />
  ) : (
    <Button type="button" variant="outline" className="h-11" onClick={() => setOpen(true)}>
      {STRINGS.records.addRepair}
    </Button>
  );
}
