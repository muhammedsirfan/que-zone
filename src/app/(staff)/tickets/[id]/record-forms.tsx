'use client';

/** One form per record type, used both to record something and to change it. */
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { useForm, useWatch, type FieldValues, type Path, type UseFormReturn } from 'react-hook-form';
import type { z } from 'zod';
import { describedBy, ErrorText, FormRow, NativeSelect } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { ActionError } from '@/server/lib/action-result';
import type { AvailableTransition } from '@/server/services/workflow';
import { ApprovalFields, EstimateFields, InspectionFields } from '@/shared/schemas/records';
import { STRINGS } from '@/shared/strings/en';
import { approvalAction, correctRecordAction, estimateAction, inspectionAction } from './actions';

/** What a form writes: a new record on the ticket, or a change to an existing one. */
export interface Target {
  ticketId: string;
  /** Set when changing an existing record. */
  recordId?: string;
}

interface Props {
  target: Target;
  onSaved?: () => void;
}

type Saved = { ok: true } | { ok: false; error: ActionError };

/** Shows server errors next to their fields, or above the button. */
function useSave<T extends FieldValues, O>(form: UseFormReturn<T, unknown, O>, onSaved?: () => void) {
  const [error, setError] = useState<string>();
  const save = async (work: () => Promise<Saved>) => {
    setError(undefined);
    const result = await work();
    if (result.ok) return onSaved?.();
    const fields = Object.entries(result.error.fieldErrors ?? {});
    for (const [name, messages] of fields) form.setError(name as Path<T>, { message: messages[0] });
    if (fields.length === 0) setError(result.error.message);
  };
  return { error, save };
}

function Submit({ busy, label }: { busy: boolean; label: string }) {
  return (
    <Button type="submit" className="h-12 self-start px-6 text-base" disabled={busy}>
      {busy ? STRINGS.common.saving : label}
    </Button>
  );
}

export function InspectionForm({ target, onSaved, findings = '' }: Props & { findings?: string }) {
  const form = useForm({ resolver: zodResolver(InspectionFields), defaultValues: { findings } });
  const { error, save } = useSave(form, onSaved);
  const errors = form.formState.errors;
  const { ticketId, recordId } = target;

  const submit = form.handleSubmit((data) =>
    save(() =>
      recordId
        ? correctRecordAction({ ticketId, table: 'inspections', recordId, fields: data })
        : inspectionAction({ ticketId, ...data }),
    ),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <FormRow id="findings" label={STRINGS.records.findings} error={errors.findings?.message}>
        <Textarea {...describedBy('findings', errors.findings?.message)} {...form.register('findings')} />
      </FormRow>
      <ErrorText message={error} />
      <Submit busy={form.formState.isSubmitting} label={STRINGS.records.saveFindings} />
    </form>
  );
}

export function EstimateForm({
  target,
  onSaved,
  amount = '',
  currency,
  notes = '',
}: Props & { amount?: string; currency: string; notes?: string }) {
  const form = useForm({
    resolver: zodResolver(EstimateFields),
    defaultValues: { amount, currency, notes },
  });
  const { error, save } = useSave(form, onSaved);
  const errors = form.formState.errors;
  const { ticketId, recordId } = target;

  const submit = form.handleSubmit((data) =>
    save(() =>
      recordId
        ? correctRecordAction({ ticketId, table: 'estimates', recordId, fields: data })
        : estimateAction({ ticketId, ...data }),
    ),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <div className="grid grid-cols-[1fr_6rem] items-start gap-2">
        <FormRow id="amount" label={STRINGS.records.amount} error={errors.amount?.message}>
          <Input
            {...describedBy('amount', errors.amount?.message)}
            {...form.register('amount')}
            inputMode="decimal"
            autoComplete="off"
            className="h-11"
          />
        </FormRow>
        <FormRow id="currency" label={STRINGS.records.currency} error={errors.currency?.message}>
          <Input
            {...describedBy('currency', errors.currency?.message)}
            {...form.register('currency')}
            maxLength={3}
            autoCapitalize="characters"
            className="h-11 uppercase"
          />
        </FormRow>
      </div>
      <FormRow id="estimateNotes" label={STRINGS.records.estimateNotes}>
        <Textarea id="estimateNotes" {...form.register('notes')} />
      </FormRow>
      <ErrorText message={error} />
      <Submit busy={form.formState.isSubmitting} label={STRINGS.records.saveEstimate} />
    </form>
  );
}

const SAVE_ONLY = '';

export function ApprovalForm({
  target,
  onSaved,
  defaults,
  next,
}: Props & {
  defaults: { decision?: 'approved' | 'rejected'; decidedByName: string; decidedAt: string };
  /** Present when recording: the estimate asked about and the moves that can follow. */
  next?: { estimateId: string; stageKey: string; version: number; moves: AvailableTransition[] };
}) {
  // The decision starts unchosen, so nobody approves a price by just pressing the button.
  const form = useForm<z.input<typeof ApprovalFields>>({
    resolver: zodResolver(ApprovalFields),
    defaultValues: defaults,
  });
  const { error, save } = useSave(form, onSaved);
  const errors = form.formState.errors;
  const decision = useWatch({ control: form.control, name: 'decision' });
  const [chosen, setChosen] = useState<string>();
  const [reason, setReason] = useState('');
  const { ticketId, recordId } = target;

  // Moves that fit the decision. Which decision a move needs comes from the workflow data.
  const moves = (next?.moves ?? []).filter(
    (move) => move.approvalDecision === null || move.approvalDecision === decision,
  );
  const usual = moves.find((move) => move.approvalDecision === decision)?.toStageKey ?? SAVE_ONLY;
  const selected = chosen !== undefined && moves.some((m) => m.toStageKey === chosen) ? chosen : usual;
  const then = moves.find((move) => move.toStageKey === selected);

  const submit = form.handleSubmit((data) =>
    save(() => {
      if (recordId) {
        return correctRecordAction({ ticketId, table: 'approvals', recordId, fields: data });
      }
      return approvalAction({
        ticketId,
        estimateId: next!.estimateId,
        ...data,
        then: then && {
          toStageKey: then.toStageKey,
          expectedFromStageKey: next!.stageKey,
          expectedVersion: next!.version,
          reason,
        },
      });
    }),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <fieldset>
        <legend className="mb-2 text-sm font-medium">{STRINGS.records.decision}</legend>
        <div className="grid grid-cols-2 gap-2">
          {(['approved', 'rejected'] as const).map((value) => (
            <label
              key={value}
              className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 has-checked:border-primary has-checked:bg-accent"
            >
              <input type="radio" value={value} {...form.register('decision')} className="size-5" />
              {STRINGS.records[value]}
            </label>
          ))}
        </div>
        <ErrorText message={errors.decision?.message} />
      </fieldset>
      <FormRow id="decidedByName" label={STRINGS.records.decidedBy} error={errors.decidedByName?.message}>
        <Input
          {...describedBy('decidedByName', errors.decidedByName?.message)}
          {...form.register('decidedByName')}
          className="h-11"
        />
      </FormRow>
      <FormRow id="decidedAt" label={STRINGS.records.decidedAt} error={errors.decidedAt?.message}>
        <Input
          {...describedBy('decidedAt', errors.decidedAt?.message)}
          {...form.register('decidedAt')}
          type="datetime-local"
          className="h-11"
        />
      </FormRow>
      {next && decision ? (
        <FormRow id="then" label={STRINGS.records.then}>
          <NativeSelect id="then" value={selected} onChange={(e) => setChosen(e.target.value)}>
            {moves.map((move) => (
              <option key={move.toStageKey} value={move.toStageKey}>
                {move.label}
              </option>
            ))}
            <option value={SAVE_ONLY}>{STRINGS.records.saveOnly}</option>
          </NativeSelect>
        </FormRow>
      ) : null}
      {then?.requiresReason ? (
        <FormRow id="thenReason" label={STRINGS.records.reason}>
          <Textarea id="thenReason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </FormRow>
      ) : null}
      <ErrorText message={error} />
      <Submit busy={form.formState.isSubmitting} label={STRINGS.records.saveDecision} />
    </form>
  );
}
