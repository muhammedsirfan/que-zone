'use client';

import { PauseCircle } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { ErrorText, FormRow, NativeSelect } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import type { AvailableTransition } from '@/server/services/workflow';
import { HOLD_REASONS } from '@/shared/domain/enums';
import { fmt } from '@/shared/strings/en';
import { useFill, useStrings } from '@/components/app/vocabulary';
import { assignAction, releaseHoldAction, setHoldAction, transitionAction } from './actions';

interface Props {
  ticketId: string;
  stageKey: string;
  version: number;
  closed: boolean;
  /** Set while the ticket is on hold. */
  hold: { reason: string; note: string | null } | null;
  /** The moves this person may make. Buttons come only from this list. */
  transitions: AvailableTransition[];
  canHold: boolean;
  /** Null when this person may not assign. */
  assignment: { current: string | null; technicians: { userId: string; displayName: string }[] } | null;
  /** The record form for the current step, when something still has to be written down. */
  form?: React.ReactNode;
}

// randomUUID exists only on https and localhost; the fallback covers a phone on the local network.
const newKey = () =>
  globalThis.crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

type Run = (work: () => Promise<{ ok: boolean; error?: string }>, onDone?: (ok: boolean) => void) => void;

export function NextStep(props: Props) {
  const STRINGS = useStrings();
  const fill = useFill();
  const { ticketId, stageKey, version, closed, hold, transitions, canHold, assignment, form } = props;
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState<AvailableTransition | 'hold' | null>(null);

  const run: Run = (work, onDone) =>
    start(async () => {
      const result = await work();
      setError(result.ok ? undefined : result.error);
      onDone?.(result.ok);
    });

  const move = (to: AvailableTransition, reason?: string) =>
    run(
      () =>
        transitionAction({
          ticketId,
          toStageKey: to.toStageKey,
          expectedFromStageKey: stageKey,
          expectedVersion: version,
          idempotencyKey: newKey(),
          reason,
        }),
      () => setAsking(null),
    );

  const main = transitions.filter((t) => t.kind !== 'cancel');
  const cancel = transitions.find((t) => t.kind === 'cancel');
  const choose = (t: AvailableTransition) => (t.requiresReason ? setAsking(t) : move(t));
  const showAssignment = assignment && !closed;
  const idle = main.length === 0 && !showAssignment && !hold && !canHold && !cancel && !form;

  return (
    <section className="rounded-xl border-2 border-primary bg-card p-4 sm:p-5">
      <h2 className="text-lg font-semibold">{STRINGS.nextStep.title}</h2>

      {closed ? <p className="mt-2">{STRINGS.nextStep.closed}</p> : null}
      {idle && !closed ? <p className="mt-2 text-muted-foreground">{STRINGS.nextStep.nothing}</p> : null}

      {hold ? (
        <div className="mt-3 rounded-xl bg-warning-surface p-3 text-warning">
          <p className="flex items-center gap-2 font-semibold">
            <PauseCircle aria-hidden className="size-5" />
            {fmt(STRINGS.nextStep.onHold, { reason: hold.reason })}
          </p>
          {hold.note ? <p className="mt-1 text-sm">{hold.note}</p> : null}
          {canHold ? (
            <Button
              variant="outline"
              className="mt-2 h-11"
              disabled={pending}
              onClick={() => run(() => releaseHoldAction({ ticketId, expectedVersion: version }))}
            >
              {STRINGS.nextStep.release}
            </Button>
          ) : null}
        </div>
      ) : null}

      {showAssignment ? (
        <Assignment
          {...assignment}
          pending={pending}
          onSave={(technicianId, done) =>
            run(() => assignAction({ ticketId, technicianId, expectedVersion: version }), done)
          }
        />
      ) : null}

      {form ? <div className="mt-4">{form}</div> : null}

      {main.length > 0 ? (
        <ul className="mt-4 flex flex-col gap-3">
          {main.map((t) => (
            <li key={t.transitionId}>
              <Button
                className="h-12 w-full text-base sm:w-auto sm:px-6"
                variant={t.enabled ? 'default' : 'secondary'}
                disabled={pending || !t.enabled}
                aria-describedby={t.enabled ? undefined : `blocked-${t.transitionId}`}
                onClick={() => choose(t)}
              >
                {t.label}
              </Button>
              {t.enabled ? null : (
                <p id={`blocked-${t.transitionId}`} className="mt-1 text-sm text-muted-foreground">
                  {STRINGS.nextStep.needed} {fill(t.blockedBy.map((b) => b.message).join(' '))}
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-3">
        <ErrorText message={error} />
      </div>

      {(canHold && !hold) || cancel ? (
        <div className="mt-3 flex flex-wrap gap-2 border-t pt-3">
          {canHold && !hold ? (
            <Button variant="outline" className="h-11" disabled={pending} onClick={() => setAsking('hold')}>
              {STRINGS.nextStep.hold}
            </Button>
          ) : null}
          {cancel ? (
            <Button
              variant="ghost"
              className="h-11 text-destructive"
              disabled={pending || !cancel.enabled}
              onClick={() => choose(cancel)}
            >
              {cancel.label}
            </Button>
          ) : null}
        </div>
      ) : null}

      <Dialog open={asking !== null} onOpenChange={(open) => !open && setAsking(null)}>
        <DialogContent aria-describedby={undefined}>
          {asking === 'hold' ? (
            <HoldForm
              pending={pending}
              onSubmit={(reason, note) =>
                run(
                  () => setHoldAction({ ticketId, expectedVersion: version, reason, note }),
                  () => setAsking(null),
                )
              }
            />
          ) : asking ? (
            <ReasonForm title={asking.label} pending={pending} onSubmit={(reason) => move(asking, reason)} />
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

/** Keyboards report every name passed over, so wait this long for the person to stop. */
const SETTLE_MS = 600;

function Assignment({
  current,
  technicians,
  pending,
  onSave,
}: {
  current: string | null;
  technicians: { userId: string; displayName: string }[];
  pending: boolean;
  onSave: (technicianId: string | null, done: (ok: boolean) => void) => void;
}) {
  const STRINGS = useStrings();
  const saved = current ?? '';
  const [selected, setSelected] = useState(saved);
  const [seen, setSeen] = useState(saved);
  // Follow the server without remounting the select, which would drop keyboard focus.
  if (seen !== saved) {
    setSeen(saved);
    setSelected(saved);
  }
  const waiting = useRef<{ timer: number; value: string }>(null);

  function save() {
    const next = waiting.current;
    if (!next) return;
    window.clearTimeout(next.timer);
    waiting.current = null;
    if (next.value === saved) return;
    onSave(next.value || null, (ok) => {
      if (!ok) setSelected(saved);
    });
  }

  return (
    <div className="mt-3 max-w-sm">
      <FormRow id="technician" label={STRINGS.nextStep.technician}>
        <NativeSelect
          id="technician"
          value={selected}
          aria-busy={pending}
          aria-describedby="technician-hint"
          onChange={(e) => {
            const value = e.target.value;
            setSelected(value);
            window.clearTimeout(waiting.current?.timer);
            waiting.current = { value, timer: window.setTimeout(save, SETTLE_MS) };
          }}
          onBlur={save}
        >
          <option value="">{STRINGS.tickets.unassigned}</option>
          {technicians.map((t) => (
            <option key={t.userId} value={t.userId}>
              {t.displayName}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
      <p id="technician-hint" className="mt-1 text-sm text-muted-foreground">
        {pending ? STRINGS.common.saving : STRINGS.nextStep.assignHint}
      </p>
    </div>
  );
}

function DialogButtons({ pending }: { pending: boolean }) {
  const STRINGS = useStrings();
  return (
    <Button type="submit" className="h-11" disabled={pending}>
      {pending ? STRINGS.common.saving : STRINGS.nextStep.confirm}
    </Button>
  );
}

function ReasonForm({
  title,
  pending,
  onSubmit,
}: {
  title: string;
  pending: boolean;
  onSubmit: (reason: string) => void;
}) {
  const STRINGS = useStrings();
  const [reason, setReason] = useState('');
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(reason);
      }}
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      <FormRow id="reason" label={STRINGS.nextStep.reason} required>
        <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} required />
      </FormRow>
      <DialogButtons pending={pending} />
    </form>
  );
}

function HoldForm({
  pending,
  onSubmit,
}: {
  pending: boolean;
  onSubmit: (reason: string, note: string) => void;
}) {
  const STRINGS = useStrings();
  const [reason, setReason] = useState<string>(HOLD_REASONS[0]);
  const [note, setNote] = useState('');
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit(reason, note);
      }}
    >
      <DialogHeader>
        <DialogTitle>{STRINGS.nextStep.hold}</DialogTitle>
      </DialogHeader>
      <FormRow id="holdReason" label={STRINGS.nextStep.holdQuestion}>
        <NativeSelect id="holdReason" value={reason} onChange={(e) => setReason(e.target.value)}>
          {HOLD_REASONS.map((r) => (
            <option key={r} value={r}>
              {STRINGS.holdReason[r]}
            </option>
          ))}
        </NativeSelect>
      </FormRow>
      <FormRow id="holdNote" label={STRINGS.nextStep.holdNote}>
        <Textarea id="holdNote" value={note} onChange={(e) => setNote(e.target.value)} />
      </FormRow>
      <DialogButtons pending={pending} />
    </form>
  );
}
