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
import {
  ApprovalFields,
  EstimateFields,
  HandoverFields,
  InspectionFields,
  RepairFields,
  TestFields,
} from '@/shared/schemas/records';
import { useStrings } from '@/components/app/vocabulary';
import {
  approvalAction,
  correctRecordAction,
  estimateAction,
  handoverAction,
  inspectionAction,
  repairAction,
  testAction,
} from './actions';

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
  const STRINGS = useStrings();
  return (
    <Button type="submit" className="h-12 self-start px-6 text-base" disabled={busy}>
      {busy ? STRINGS.common.saving : label}
    </Button>
  );
}

export function InspectionForm({ target, onSaved, findings = '' }: Props & { findings?: string }) {
  const STRINGS = useStrings();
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
  const STRINGS = useStrings();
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

/** What a form needs in order to offer a stage move together with its record. */
export interface Next {
  stageKey: string;
  version: number;
  moves: AvailableTransition[];
}

/**
 * The "what happens next?" choice. Moves that fit the result are offered; which result a move needs comes
 * from the workflow data.
 */
function useThen(next: Next | undefined, result: string | null | undefined) {
  const STRINGS = useStrings();
  const [chosen, setChosen] = useState<string>();
  const [reason, setReason] = useState('');
  const moves = (next?.moves ?? []).filter((move) => move.needs === null || move.needs === result);
  const usual = moves.find((move) => move.needs === result)?.toStageKey ?? SAVE_ONLY;
  const selected = chosen !== undefined && moves.some((m) => m.toStageKey === chosen) ? chosen : usual;
  const move = moves.find((m) => m.toStageKey === selected);

  const input = move && {
    toStageKey: move.toStageKey,
    expectedFromStageKey: next!.stageKey,
    expectedVersion: next!.version,
    reason,
  };
  const fields =
    next && result ? (
      <>
        <FormRow id="then" label={STRINGS.records.then}>
          <NativeSelect id="then" value={selected} onChange={(e) => setChosen(e.target.value)}>
            {moves.map((m) => (
              <option key={m.toStageKey} value={m.toStageKey}>
                {m.label}
              </option>
            ))}
            <option value={SAVE_ONLY}>{STRINGS.records.saveOnly}</option>
          </NativeSelect>
        </FormRow>
        {move?.requiresReason ? (
          <FormRow id="thenReason" label={STRINGS.records.reason}>
            <Textarea id="thenReason" value={reason} onChange={(e) => setReason(e.target.value)} />
          </FormRow>
        ) : null}
      </>
    ) : null;
  return { input, fields };
}

/** Two large choices. Nothing is chosen at first, so nobody records a result by just pressing save. */
function Choice({
  legend,
  options,
  error,
  field,
}: {
  legend: string;
  options: readonly ('approved' | 'rejected' | 'passed' | 'failed')[];
  error?: string;
  field: React.ComponentProps<'input'>;
}) {
  const STRINGS = useStrings();
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="grid grid-cols-2 gap-2">
        {options.map((value) => (
          <label
            key={value}
            className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3 has-checked:border-primary has-checked:bg-accent"
          >
            <input type="radio" {...field} value={value} className="size-5" />
            {STRINGS.records[value]}
          </label>
        ))}
      </div>
      <ErrorText message={error} />
    </fieldset>
  );
}

export function ApprovalForm({
  target,
  onSaved,
  defaults,
  next,
}: Props & {
  defaults: { decision?: 'approved' | 'rejected'; decidedByName: string; decidedAt: string };
  /** Present when recording: the estimate asked about and the moves that can follow. */
  next?: Next & { estimateId: string };
}) {
  const STRINGS = useStrings();
  const form = useForm<z.input<typeof ApprovalFields>>({
    resolver: zodResolver(ApprovalFields),
    defaultValues: defaults,
  });
  const { error, save } = useSave(form, onSaved);
  const errors = form.formState.errors;
  const then = useThen(next, useWatch({ control: form.control, name: 'decision' }));
  const { ticketId, recordId } = target;

  const submit = form.handleSubmit((data) =>
    save(() =>
      recordId
        ? correctRecordAction({ ticketId, table: 'approvals', recordId, fields: data })
        : approvalAction({ ticketId, estimateId: next!.estimateId, ...data, then: then.input }),
    ),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <Choice
        legend={STRINGS.records.decision}
        options={['approved', 'rejected']}
        error={errors.decision?.message}
        field={form.register('decision')}
      />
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
      {then.fields}
      <ErrorText message={error} />
      <Submit busy={form.formState.isSubmitting} label={STRINGS.records.saveDecision} />
    </form>
  );
}

export function RepairForm({ target, onSaved, notes = '' }: Props & { notes?: string }) {
  const STRINGS = useStrings();
  const form = useForm({ resolver: zodResolver(RepairFields), defaultValues: { notes } });
  const { error, save } = useSave(form, onSaved);
  const errors = form.formState.errors;
  const { ticketId, recordId } = target;

  const submit = form.handleSubmit((data) =>
    save(() =>
      recordId
        ? correctRecordAction({ ticketId, table: 'repair_entries', recordId, fields: data })
        : repairAction({ ticketId, ...data }),
    ),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <FormRow id="repairNotes" label={STRINGS.records.repairNotes} error={errors.notes?.message}>
        <Textarea {...describedBy('repairNotes', errors.notes?.message)} {...form.register('notes')} />
      </FormRow>
      <ErrorText message={error} />
      <Submit busy={form.formState.isSubmitting} label={STRINGS.records.saveRepair} />
    </form>
  );
}

export function TestForm({
  target,
  onSaved,
  outcome,
  notes = '',
  next,
}: Props & { outcome?: 'passed' | 'failed'; notes?: string; next?: Next }) {
  const STRINGS = useStrings();
  const form = useForm<z.input<typeof TestFields>>({
    resolver: zodResolver(TestFields),
    defaultValues: { outcome, notes },
  });
  const { error, save } = useSave(form, onSaved);
  const errors = form.formState.errors;
  const then = useThen(next, useWatch({ control: form.control, name: 'outcome' }));
  const { ticketId, recordId } = target;

  const submit = form.handleSubmit((data) =>
    save(() =>
      recordId
        ? correctRecordAction({ ticketId, table: 'test_results', recordId, fields: data })
        : testAction({ ticketId, ...data, then: then.input }),
    ),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <Choice
        legend={STRINGS.records.outcome}
        options={['passed', 'failed']}
        error={errors.outcome?.message}
        field={form.register('outcome')}
      />
      <FormRow id="testNotes" label={STRINGS.records.testNotes}>
        <Textarea id="testNotes" {...form.register('notes')} />
      </FormRow>
      {then.fields}
      <ErrorText message={error} />
      <Submit busy={form.formState.isSubmitting} label={STRINGS.records.saveTest} />
    </form>
  );
}

export function HandoverForm({
  target,
  defaults,
}: {
  target: Target;
  defaults: { collectedByName: string; collectedAt: string };
}) {
  const STRINGS = useStrings();
  const form = useForm({ resolver: zodResolver(HandoverFields), defaultValues: { ...defaults, notes: '' } });
  const { error, save } = useSave(form);
  const errors = form.formState.errors;

  const submit = form.handleSubmit((data) =>
    save(() => handoverAction({ ticketId: target.ticketId, ...data })),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <FormRow
        id="collectedByName"
        label={STRINGS.records.collectedBy}
        error={errors.collectedByName?.message}
      >
        <Input
          {...describedBy('collectedByName', errors.collectedByName?.message)}
          {...form.register('collectedByName')}
          className="h-11"
        />
      </FormRow>
      <FormRow id="collectedAt" label={STRINGS.records.collectedAt} error={errors.collectedAt?.message}>
        <Input
          {...describedBy('collectedAt', errors.collectedAt?.message)}
          {...form.register('collectedAt')}
          type="datetime-local"
          className="h-11"
        />
      </FormRow>
      <FormRow id="handoverNotes" label={STRINGS.records.handoverNotes}>
        <Textarea id="handoverNotes" {...form.register('notes')} />
      </FormRow>
      <ErrorText message={error} />
      <Submit busy={form.formState.isSubmitting} label={STRINGS.records.saveHandover} />
    </form>
  );
}
