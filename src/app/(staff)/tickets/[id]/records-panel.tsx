'use client';

import { useState } from 'react';
import { EstimateRows } from '@/components/app/estimate-rows';
import { Panel } from '@/components/app/panel';
import type { EstimateLineFields } from '@/shared/schemas/records';
import { Button } from '@/components/ui/button';
import { fmt } from '@/shared/strings/en';
import { useStrings } from '@/components/app/vocabulary';
import { ApprovalForm, EstimateForm, InspectionForm, RepairForm, TestForm } from './record-forms';

interface Version {
  id: string;
  /** The main value, then any further text. */
  title: string;
  text: string | null;
  meta: string;
  /** Estimate lines, subtotal and VAT. */
  rows?: RecordRow[];
}

export interface RecordRow {
  label: string;
  value: string;
}

type Edit =
  | { kind: 'inspection'; findings: string }
  | {
      kind: 'estimate';
      lines: EstimateLineFields[];
      amount: string;
      currency: string;
      notes: string;
      taxRateBp: number;
    }
  | { kind: 'approval'; decision: 'approved' | 'rejected'; decidedByName: string; decidedAt: string }
  | { kind: 'repair'; notes: string }
  | { kind: 'test'; outcome: 'passed' | 'failed'; notes: string };

export interface RecordView {
  heading: string;
  current: Version;
  previous: Version[];
  /** Null when this person may not change it. */
  edit: Edit | null;
}

export function RecordsPanel({ ticketId, records }: { ticketId: string; records: RecordView[] }) {
  const STRINGS = useStrings();
  if (records.length === 0) return null;
  return (
    <Panel title={STRINGS.records.title}>
      <ul className="flex flex-col gap-3">
        {records.map((record) => (
          // A saved change brings a new id, which closes the open form.
          <Item key={record.current.id} ticketId={ticketId} record={record} />
        ))}
      </ul>
    </Panel>
  );
}

function Body({ version }: { version: Version }) {
  return (
    <>
      <p className="font-medium whitespace-pre-wrap">{version.title}</p>
      {version.text ? <p className="whitespace-pre-wrap">{version.text}</p> : null}
      <EstimateRows rows={version.rows ?? []} />
      <p className="text-sm text-muted-foreground">{version.meta}</p>
    </>
  );
}

function EditForm({
  edit,
  ...props
}: {
  edit: Edit;
  target: { ticketId: string; recordId: string };
  onSaved: () => void;
}) {
  switch (edit.kind) {
    case 'inspection':
      return <InspectionForm {...props} findings={edit.findings} />;
    case 'estimate':
      return (
        <EstimateForm
          {...props}
          lines={edit.lines}
          amount={edit.amount}
          currency={edit.currency}
          notes={edit.notes}
          taxRateBp={edit.taxRateBp}
        />
      );
    case 'approval':
      return <ApprovalForm {...props} defaults={edit} />;
    case 'repair':
      return <RepairForm {...props} notes={edit.notes} />;
    case 'test':
      return <TestForm {...props} outcome={edit.outcome} notes={edit.notes} />;
  }
}

function Item({ ticketId, record }: { ticketId: string; record: RecordView }) {
  const STRINGS = useStrings();
  const [editing, setEditing] = useState(false);
  const { heading, current, previous, edit } = record;
  const target = { ticketId, recordId: current.id };
  const done = () => setEditing(false);

  return (
    <li className="rounded-xl border p-3">
      <h3 className="text-sm text-muted-foreground">{heading}</h3>
      {editing && edit ? (
        <div className="mt-2 flex flex-col gap-2">
          <EditForm edit={edit} target={target} onSaved={done} />
          <Button type="button" variant="outline" className="h-11 self-start" onClick={done}>
            {STRINGS.common.cancel}
          </Button>
        </div>
      ) : (
        <>
          <Body version={current} />
          {edit ? (
            <Button
              type="button"
              variant="ghost"
              className="mt-1 h-11"
              aria-label={fmt(STRINGS.records.changeOf, { name: heading })}
              onClick={() => setEditing(true)}
            >
              {STRINGS.records.change}
            </Button>
          ) : null}
        </>
      )}
      {previous.length > 0 ? (
        <details className="mt-2 text-sm text-muted-foreground">
          <summary className="min-h-11 content-center">{STRINGS.records.earlier}</summary>
          <ul className="mt-1 flex flex-col gap-2">
            {previous.map((version) => (
              <li key={version.id}>
                <Body version={version} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </li>
  );
}
