'use client';

import { FileDown, Printer, Receipt } from 'lucide-react';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { ErrorText } from '@/components/app/form';
import { Panel } from '@/components/app/panel';
import { Button, buttonVariants } from '@/components/ui/button';
import { useStrings } from '@/components/app/vocabulary';
import { changeTagAction } from './tag-actions';

export function TagPanel({
  ticketId,
  off,
  canPrint,
  canManage,
}: {
  ticketId: string;
  off: boolean;
  canPrint: boolean;
  canManage: boolean;
}) {
  const STRINGS = useStrings();
  const text = STRINGS.tag;
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  function change(action: 'regenerate' | 'revoke') {
    start(async () => {
      const result = await changeTagAction(ticketId, action);
      setError(result.ok ? undefined : result.error.message);
    });
  }

  // Opening the line first is the confirmation: both actions kill printed labels.
  const confirm = (action: 'regenerate' | 'revoke', label: string, yes: string) => (
    <details>
      <summary className="flex min-h-11 cursor-pointer items-center text-sm text-primary">{label}</summary>
      <p className="mb-2 text-sm text-muted-foreground">{text.warn}</p>
      <Button
        type="button"
        variant="outline"
        className="h-11"
        disabled={pending}
        onClick={() => change(action)}
      >
        {yes}
      </Button>
    </details>
  );

  return (
    <Panel title={text.title}>
      {off ? <p className="mb-2 text-sm">{text.off}</p> : null}
      {canPrint && !off ? (
        <div className="flex flex-wrap gap-2">
          <Link
            href={`/tickets/${ticketId}/label`}
            className={buttonVariants({ variant: 'outline', className: 'h-11 gap-2' })}
          >
            <Printer aria-hidden className="size-4" />
            {text.print}
          </Link>
          <a
            href={`/tickets/${ticketId}/label/pdf`}
            download
            className={buttonVariants({ variant: 'outline', className: 'h-11 gap-2' })}
          >
            <FileDown aria-hidden className="size-4" />
            {STRINGS.labels.pdf}
          </a>
        </div>
      ) : null}
      {canPrint ? (
        <div className="mt-2 flex flex-wrap gap-2">
          <Link
            href={`/tickets/${ticketId}/receipt`}
            className={buttonVariants({ variant: 'outline', className: 'h-11 gap-2' })}
          >
            <Receipt aria-hidden className="size-4" />
            {STRINGS.print.receiptButton}
          </Link>
          <Link
            href={`/tickets/${ticketId}/handover-note`}
            className={buttonVariants({ variant: 'outline', className: 'h-11 gap-2' })}
          >
            <Receipt aria-hidden className="size-4" />
            {STRINGS.print.handoverNoteButton}
          </Link>
        </div>
      ) : null}
      {canManage ? (
        <div className="mt-1">
          {confirm('regenerate', text.regenerate, text.confirmRegenerate)}
          {off ? null : confirm('revoke', text.revoke, text.confirmRevoke)}
        </div>
      ) : null}
      <ErrorText message={error} />
    </Panel>
  );
}
