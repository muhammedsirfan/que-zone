'use client';

/** One form per record type, used both to record something and to change it. */
import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  useFieldArray,
  useForm,
  useWatch,
  type FieldValues,
  type Path,
  type UseFormReturn,
} from 'react-hook-form';
import type { z } from 'zod';
import { describedBy, ErrorText, FormRow, NativeSelect } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { ActionError } from '@/server/lib/action-result';
import type { AvailableTransition } from '@/server/services/workflow';
import {
  ApprovalFields,
  ESTIMATE_LINE_KINDS,
  EstimateFields,
  type EstimateLineFields,
  HandoverFields,
  InspectionFields,
  RepairFields,
  TestFields,
} from '@/shared/schemas/records';
import { useFill, useStrings } from '@/components/app/vocabulary';
import { computeEstimate } from '@/shared/domain/estimate';
import { formatMoney } from '@/shared/domain/money';
import { fmt } from '@/shared/strings/en';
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

function Submit({ busy, label, disabled = false }: { busy: boolean; label: string; disabled?: boolean }) {
  const STRINGS = useStrings();
  return (
    <Button type="submit" className="h-12 self-start px-6 text-base" disabled={busy || disabled}>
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

const BLANK_LINE = { kind: 'labour' as const, description: '', quantity: '1', unitPrice: '' };

export function EstimateForm({
  target,
  onSaved,
  lines,
  amount = '',
  currency,
  notes = '',
  taxRateBp,
}: Props & {
  /** The lines of the estimate being changed. */
  lines?: EstimateLineFields[];
  /** An older estimate had one price and no lines; it becomes one line. */
  amount?: string;
  currency: string;
  notes?: string;
  taxRateBp: number;
}) {
  const STRINGS = useStrings();
  const fill = useFill();
  const start = lines?.length
    ? lines
    : [
        amount
          ? {
              kind: 'other' as const,
              description: STRINGS.records.estimate,
              quantity: '1',
              unitPrice: amount,
            }
          : BLANK_LINE,
      ];
  const form = useForm({
    resolver: zodResolver(EstimateFields),
    defaultValues: { lines: start, currency, notes },
  });
  const rows = useFieldArray({ control: form.control, name: 'lines' });
  const { error, save } = useSave(form, onSaved);
  const errors = form.formState.errors;
  const { ticketId, recordId } = target;
  const watched = useWatch({ control: form.control });
  // Only for showing the total while typing; the server works the real numbers out again.
  const code = (watched.currency ?? currency).toUpperCase();
  const totals = Intl.supportedValuesOf('currency').includes(code)
    ? computeEstimate(
        (watched.lines ?? []).map((l) => ({ quantity: l?.quantity ?? '', unitPrice: l?.unitPrice ?? '' })),
        taxRateBp,
        code,
      )
    : null;

  const submit = form.handleSubmit((data) =>
    save(() =>
      recordId
        ? correctRecordAction({ ticketId, table: 'estimates', recordId, fields: data })
        : estimateAction({ ticketId, ...data }),
    ),
  );

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3">
      <ul className="flex flex-col gap-3">
        {rows.fields.map((row, i) => {
          const e = errors.lines?.[i];
          return (
            <li key={row.id} className="flex flex-col gap-2 rounded-xl border p-3">
              <div className="grid grid-cols-[8rem_1fr] items-start gap-2">
                <FormRow id={`line-${i}-kind`} label={STRINGS.records.lineKind} error={e?.kind?.message}>
                  <NativeSelect id={`line-${i}-kind`} {...form.register(`lines.${i}.kind`)}>
                    {ESTIMATE_LINE_KINDS.map((kind) => (
                      <option key={kind} value={kind}>
                        {STRINGS.records[kind]}
                      </option>
                    ))}
                  </NativeSelect>
                </FormRow>
                <FormRow
                  id={`line-${i}-description`}
                  label={STRINGS.records.lineDescription}
                  error={e?.description?.message}
                >
                  <Input
                    {...describedBy(`line-${i}-description`, e?.description?.message)}
                    {...form.register(`lines.${i}.description`)}
                    autoComplete="off"
                    className="h-11"
                  />
                </FormRow>
              </div>
              <div className="grid grid-cols-[6rem_1fr_auto] items-start gap-2">
                <FormRow
                  id={`line-${i}-quantity`}
                  label={STRINGS.records.lineQuantity}
                  error={e?.quantity?.message}
                >
                  <Input
                    {...describedBy(`line-${i}-quantity`, e?.quantity?.message)}
                    {...form.register(`lines.${i}.quantity`)}
                    inputMode="decimal"
                    autoComplete="off"
                    className="h-11"
                  />
                </FormRow>
                <FormRow
                  id={`line-${i}-unitPrice`}
                  label={STRINGS.records.lineUnitPrice}
                  error={e?.unitPrice?.message}
                >
                  <Input
                    {...describedBy(`line-${i}-unitPrice`, e?.unitPrice?.message)}
                    {...form.register(`lines.${i}.unitPrice`)}
                    inputMode="decimal"
                    autoComplete="off"
                    className="h-11"
                  />
                </FormRow>
                <Button
                  type="button"
                  variant="ghost"
                  className="mt-6 h-11"
                  disabled={rows.fields.length === 1}
                  aria-label={fill(fmt(STRINGS.records.removeLine, { n: i + 1 }))}
                  onClick={() => rows.remove(i)}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
              {totals && totals.lineTotals[i] ? (
                <p className="text-right text-sm text-muted-foreground tabular-nums">
                  {fmt(STRINGS.common.labelValue, {
                    label: STRINGS.records.lineTotal,
                    value: formatMoney(totals.lineTotals[i]!, code),
                  })}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
      <ErrorText message={errors.lines?.message ?? errors.lines?.root?.message} />
      <Button
        type="button"
        variant="outline"
        className="h-11 self-start"
        onClick={() => rows.append(BLANK_LINE)}
      >
        <Plus aria-hidden />
        {STRINGS.records.addLine}
      </Button>
      <div className="grid grid-cols-[6rem_1fr] items-start gap-2">
        <FormRow id="currency" label={STRINGS.records.currency} error={errors.currency?.message}>
          <Input
            {...describedBy('currency', errors.currency?.message)}
            {...form.register('currency')}
            maxLength={3}
            autoCapitalize="characters"
            className="h-11 uppercase"
          />
        </FormRow>
        <FormRow id="estimateNotes" label={STRINGS.records.estimateNotes}>
          <Textarea id="estimateNotes" {...form.register('notes')} />
        </FormRow>
      </div>
      {totals ? (
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 rounded-xl bg-muted p-3 tabular-nums">
          <dt>{STRINGS.records.subtotal}</dt>
          <dd className="text-right">{formatMoney(totals.subtotalMinor, code)}</dd>
          <dt>{fmt(STRINGS.records.taxLine, { rate: String(taxRateBp / 100) })}</dt>
          <dd className="text-right">{formatMoney(totals.taxMinor, code)}</dd>
          <dt className="font-semibold">{STRINGS.records.total}</dt>
          <dd className="text-right text-lg font-semibold">{formatMoney(totals.totalMinor, code)}</dd>
        </dl>
      ) : null}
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
  blocked = false,
}: {
  target: Target;
  defaults: { collectedByName: string; collectedAt: string };
  /** Some item is not ticked yet, so the ticket cannot close. */
  blocked?: boolean;
}) {
  const STRINGS = useStrings();
  const fill = useFill();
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
      {blocked ? (
        <p className="text-sm font-medium text-warning">{fill(STRINGS.records.mustTickFirst)}</p>
      ) : null}
      <Submit busy={form.formState.isSubmitting} disabled={blocked} label={STRINGS.records.saveHandover} />
    </form>
  );
}
