'use client';

import { useState, useTransition } from 'react';
import { FormRow } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { fillDeep } from '@/shared/domain/vocabulary';
import { fmt, type STRINGS } from '@/shared/strings/en';
import { callbackAction, decideAction, messageAction } from './actions';

/** The page's texts after the business's own words are filled in. */
type Text = ReturnType<typeof fillDeep<typeof STRINGS.publicStatus>>;

/** Approve or decline the estimate on show. The name is required and a dialog asks once more. */
export function DecisionForm({
  token,
  estimateId,
  total,
  text,
}: {
  token: string;
  estimateId: string;
  total: string;
  text: Text;
}) {
  const [name, setName] = useState('');
  const [asking, setAsking] = useState<'approved' | 'rejected' | null>(null);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  const choose = (decision: 'approved' | 'rejected') => {
    if (!name.trim()) {
      setError(text.nameNeeded);
      return;
    }
    setError(undefined);
    setAsking(decision);
  };

  const send = (decision: 'approved' | 'rejected') =>
    start(async () => {
      const result = await decideAction(token, { estimateId, decision, name });
      setAsking(null);
      setError(result.ok ? undefined : result.error);
    });

  return (
    <div className="mt-4 flex flex-col gap-3">
      <FormRow id="decision-name" label={text.yourName} error={error}>
        <Input
          id="decision-name"
          value={name}
          autoComplete="name"
          maxLength={200}
          aria-invalid={!!error}
          aria-describedby={error ? 'decision-name-error' : undefined}
          onChange={(event) => setName(event.target.value)}
        />
      </FormRow>
      <div className="flex gap-3">
        <Button type="button" className="min-h-11 flex-1" onClick={() => choose('approved')}>
          {text.approve}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-11 flex-1"
          onClick={() => choose('rejected')}
        >
          {text.decline}
        </Button>
      </div>

      <Dialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {asking === 'approved' ? text.confirmApproveTitle : text.confirmDeclineTitle}
            </DialogTitle>
          </DialogHeader>
          <p>{fmt(asking === 'approved' ? text.confirmApproveBody : text.confirmDeclineBody, { total })}</p>
          <div className="flex gap-3">
            <Button
              type="button"
              className="min-h-11"
              disabled={pending}
              onClick={() => asking && send(asking)}
            >
              {text.confirm}
            </Button>
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setAsking(null)}>
              {text.back}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** "Call me": a time and a note, both optional. */
export function CallbackForm({ token, text }: { token: string; text: Text }) {
  const [time, setTime] = useState('');
  const [note, setNote] = useState('');
  const [state, setState] = useState<'idle' | 'sent'>('idle');
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  if (state === 'sent') return <p role="status">{text.callbackDone}</p>;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const result = await callbackAction(token, { preferredTime: time, note });
          if (result.ok) setState('sent');
          else setError(result.error);
        });
      }}
    >
      <p className="text-sm text-muted-foreground">{text.callbackHint}</p>
      <FormRow id="callback-time" label={text.callbackTime}>
        <Input id="callback-time" value={time} maxLength={200} onChange={(e) => setTime(e.target.value)} />
      </FormRow>
      <FormRow id="callback-note" label={text.callbackNote}>
        <Textarea
          id="callback-note"
          value={note}
          maxLength={1000}
          onChange={(e) => setNote(e.target.value)}
        />
      </FormRow>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="min-h-11" disabled={pending}>
        {text.callbackSend}
      </Button>
    </form>
  );
}

/** A message to the shop (M38): staff see it in Customer requests and the company is emailed. */
export function MessageForm({ token, text }: { token: string; text: Text }) {
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        setError(undefined);
        start(async () => {
          const result = await messageAction(token, { message });
          if (result.ok) {
            setMessage('');
            setSent(true);
          } else setError(result.error);
        });
      }}
    >
      <p className="text-sm text-muted-foreground">{text.messageHint}</p>
      <FormRow id="customer-message" label={text.messageLabel} required>
        <Textarea
          id="customer-message"
          value={message}
          required
          maxLength={1000}
          onChange={(e) => {
            setMessage(e.target.value);
            setSent(false);
          }}
        />
      </FormRow>
      {sent ? <p role="status">{text.messageSent}</p> : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" className="min-h-11" disabled={pending || !message.trim()}>
        {text.messageSend}
      </Button>
    </form>
  );
}
