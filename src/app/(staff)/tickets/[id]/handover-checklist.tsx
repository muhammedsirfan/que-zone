'use client';

import { Check, Circle } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { Panel } from '@/components/app/panel';
import { useFill, useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { parseScan } from '@/shared/scan/parse';
import { fmt } from '@/shared/strings/en';
import { handoverCheckAction, handoverScanAction } from './actions';

export interface ChecklistItem {
  id: string;
  label: string;
  position: number;
  checked: boolean;
  method: 'scan' | 'manual' | null;
}

type Message = { tone: 'ok' | 'error'; text: string };

/**
 * Every item has to be handed back before the ticket can close (Q16, Q65). A scanner types the sticker's
 * address into the box and sends Enter; ticking by hand works too, and can be undone.
 */
export function HandoverChecklist({ ticketId, items }: { ticketId: string; items: ChecklistItem[] }) {
  const STRINGS = useStrings();
  const fill = useFill();
  const [message, setMessage] = useState<Message>();
  const [busy, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const left = items.filter((i) => !i.checked).length;

  function scan(event: React.SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    const box = input.current;
    const result = box ? parseScan(box.value) : null;
    if (!box || !result) return;
    if (result.kind !== 'tag') return setMessage({ tone: 'error', text: STRINGS.records.scanNotSticker });
    box.value = '';
    start(async () => {
      const done = await handoverScanAction({ ticketId, token: result.token });
      if (!done.ok) setMessage({ tone: 'error', text: done.error.message });
      else if (done.data.itemId === null) setMessage({ tone: 'ok', text: STRINGS.records.scanAllDone });
      else {
        const name = items.find((i) => i.id === done.data.itemId)?.label ?? '';
        setMessage({ tone: 'ok', text: fmt(STRINGS.records.scanOk, { name }) });
      }
      box.focus();
    });
  }

  function tick(item: ChecklistItem, checked: boolean) {
    start(async () => {
      const done = await handoverCheckAction({ ticketId, itemId: item.id, checked });
      setMessage(done.ok ? undefined : { tone: 'error', text: done.error.message });
    });
  }

  return (
    <Panel title={STRINGS.records.handoverItems}>
      <p className="mb-3 text-sm text-muted-foreground">{STRINGS.records.handoverItemsHint}</p>
      <form onSubmit={scan} className="mb-3 flex gap-2">
        <label htmlFor="handover-scan" className="sr-only">
          {STRINGS.records.scanLabel}
        </label>
        <Input
          id="handover-scan"
          ref={input}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder={STRINGS.records.scanPlaceholder}
          className="h-11"
        />
        {/* Never disabled: Enter in a form whose submit button is disabled does nothing, so a second sticker
            scanned while the first is saving would be lost. Server actions from one page run one at a time. */}
        <Button type="submit" variant="outline" className="h-11">
          {STRINGS.records.scanButton}
        </Button>
      </form>
      <div role="status" aria-live="polite" className="min-h-6">
        {message ? (
          <p
            className={
              message.tone === 'error'
                ? 'mb-2 rounded-lg bg-destructive/10 p-2 font-medium text-destructive'
                : 'mb-2 font-medium text-success'
            }
          >
            {fill(message.text)}
          </p>
        ) : null}
      </div>
      <ul className="flex flex-col gap-2">
        {items.map((item) => (
          <li key={item.id}>
            <label
              className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border p-3 ${
                item.checked ? 'border-success/40 bg-success/10' : ''
              }`}
            >
              <input
                type="checkbox"
                className="size-5"
                checked={item.checked}
                disabled={busy}
                aria-label={fmt(STRINGS.records.itemTick, { name: item.label })}
                onChange={(e) => tick(item, e.target.checked)}
              />
              <span className="min-w-0 flex-1">
                <span className="block font-medium break-words">
                  {fmt(STRINGS.common.labelValue, {
                    label: `${fill('{Item}')} ${item.position}`,
                    value: item.label,
                  })}
                </span>
                <span className="flex items-center gap-1 text-sm text-muted-foreground">
                  {item.checked ? (
                    <Check className="size-4" aria-hidden />
                  ) : (
                    <Circle className="size-4" aria-hidden />
                  )}
                  {item.checked
                    ? item.method === 'scan'
                      ? STRINGS.records.tickedByScan
                      : STRINGS.records.tickedByHand
                    : STRINGS.records.notTicked}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-sm font-medium">
        {fill(left === 0 ? STRINGS.records.allTicked : fmt(STRINGS.records.leftToTick, { n: left }))}
      </p>
    </Panel>
  );
}
