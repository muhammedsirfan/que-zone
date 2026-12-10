'use client';

import { FileDown, Printer, Receipt } from 'lucide-react';
import Link from 'next/link';
import { useState, useTransition } from 'react';
import { ConfirmDialog } from '@/components/app/confirm-dialog';
import { ErrorText } from '@/components/app/form';
import { Panel } from '@/components/app/panel';
import { buttonVariants } from '@/components/ui/button';
import { useStrings } from '@/components/app/vocabulary';
import { changeTagAction } from './tag-actions';

export function TagPanel({
  ticketId,
  off,
  canPrint,
  canManage,
  handoverNote,
}: {
  ticketId: string;
  off: boolean;
  canPrint: boolean;
  canManage: boolean;
  handoverNote: boolean;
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

  // Both actions kill printed labels, so each asks first.
  const confirm = (action: 'regenerate' | 'revoke', label: string, yes: string) => (
    <ConfirmDialog
      trigger={label}
      title={label}
      body={text.warn}
      confirm={yes}
      disabled={pending}
      onConfirm={() => change(action)}
    />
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
          {handoverNote ? (
            <Link
              href={`/tickets/${ticketId}/handover-note`}
              className={buttonVariants({ variant: 'outline', className: 'h-11 gap-2' })}
            >
              <Receipt aria-hidden className="size-4" />
              {STRINGS.print.handoverNoteButton}
            </Link>
          ) : null}
        </div>
      ) : null}
      {canManage ? (
        <div className="mt-1 flex flex-wrap gap-x-6">
          {confirm('regenerate', text.regenerate, text.confirmRegenerate)}
          {off ? null : confirm('revoke', text.revoke, text.confirmRevoke)}
        </div>
      ) : null}
      <ErrorText message={error} />
    </Panel>
  );
}
