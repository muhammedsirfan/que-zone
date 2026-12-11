'use client';

import { Copy, Mail } from 'lucide-react';
import { useState, useTransition } from 'react';
import { ConfirmDialog } from '@/components/app/confirm-dialog';
import { ErrorText } from '@/components/app/form';
import { Panel } from '@/components/app/panel';
import { useFill, useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { fmt } from '@/shared/strings/en';
import { callbackDoneAction, changeTrackingAction, emailTrackingAction } from './tracking-actions';

interface Callback {
  id: string;
  kind: 'callback' | 'message';
  preferredTime: string | null;
  note: string | null;
  status: 'open' | 'done';
}

/** The customer's link (copy, switch off, replace) and the "call me" requests that came through it. */
export function TrackingPanel({
  ticketId,
  link,
  canManage,
  canMarkDone,
  callbacks,
  canEmail,
}: {
  ticketId: string;
  /** Null when the link is switched off. */
  link: string | null;
  canManage: boolean;
  canMarkDone: boolean;
  callbacks: Callback[];
  /** May send the link to the customer's email (`ticket.update`). */
  canEmail: boolean;
}) {
  const text = useStrings().trackingPanel;
  const fill = useFill();
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const change = (action: 'regenerate' | 'revoke') =>
    start(async () => {
      const result = await changeTrackingAction(ticketId, action);
      setError(result.ok ? undefined : result.error.message);
    });

  const confirm = (action: 'regenerate' | 'revoke', label: string, yes: string) => (
    <ConfirmDialog
      trigger={label}
      title={label}
      body={fill(text.warn)}
      confirm={yes}
      disabled={pending}
      onConfirm={() => change(action)}
    />
  );

  return (
    <Panel title={text.title}>
      {link ? (
        <>
          <p className="mb-2 text-sm text-muted-foreground">{text.hint}</p>
          <div className="flex flex-wrap gap-2">
            <input
              readOnly
              aria-label={text.title}
              value={link}
              className="h-11 min-w-0 flex-1 rounded-lg border border-input bg-card px-3 text-sm"
              onFocus={(event) => event.currentTarget.select()}
            />
            <Button
              type="button"
              variant="outline"
              className="h-11 gap-2"
              onClick={() => {
                void navigator.clipboard?.writeText(link);
                setMessage(text.copied);
              }}
            >
              <Copy aria-hidden className="size-4" />
              {text.copy}
            </Button>
          </div>
          {message ? (
            <p role="status" className="mt-1 text-sm">
              {message}
            </p>
          ) : null}
          {canEmail ? (
            <Button
              type="button"
              variant="outline"
              className="mt-2 h-11 gap-2"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  const result = await emailTrackingAction(ticketId);
                  if (!result.ok || result.data === 'failed') {
                    setError(result.ok ? text.failed : result.error.message);
                    setMessage(undefined);
                    return;
                  }
                  setError(undefined);
                  setMessage(result.data === 'sent' ? text.sent : text.logged);
                })
              }
            >
              <Mail aria-hidden className="size-4" />
              {text.send}
            </Button>
          ) : null}
        </>
      ) : (
        <p className="mb-2 text-sm">{text.off}</p>
      )}
      {canManage ? (
        <div className="mt-1 flex flex-wrap gap-x-6">
          {confirm('regenerate', text.regenerate, text.confirmRegenerate)}
          {link ? confirm('revoke', text.revoke, text.confirmRevoke) : null}
        </div>
      ) : null}
      <ErrorText message={error} />

      {callbacks.length > 0 ? (
        <div className="mt-3 border-t pt-3">
          <h3 className="text-sm font-medium">{text.callbacks}</h3>
          <ul className="mt-2 flex flex-col gap-3">
            {callbacks.map((row) => (
              <li key={row.id} className="text-sm">
                <p className="font-medium">
                  {row.kind === 'message'
                    ? text.messageFrom
                    : row.status === 'open'
                      ? text.callbackOpen
                      : text.callbackClosed}
                </p>
                {row.preferredTime ? <p>{fmt(text.callbackWhen, { time: row.preferredTime })}</p> : null}
                {row.note ? <p className="whitespace-pre-wrap">{row.note}</p> : null}
                {row.status === 'open' && canMarkDone ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="mt-1 h-11"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        const result = await callbackDoneAction(ticketId, row.id);
                        setError(result.ok ? undefined : result.error.message);
                      })
                    }
                  >
                    {row.kind === 'message' ? text.messageDone : text.callbackDone}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Panel>
  );
}
