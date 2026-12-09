'use client';

import { X } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MAX_ACCESSORIES } from '@/shared/schemas/tickets';
import { fmt } from '@/shared/strings/en';
import { useStrings } from './vocabulary';

/** Accessories as chips: type one, press Enter (or comma), it becomes a chip. */
export function AccessoryChips({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string[];
  onChange: (next: string[]) => void;
}) {
  const STRINGS = useStrings();
  const [draft, setDraft] = useState('');
  const full = value.length >= MAX_ACCESSORIES;

  function add() {
    const name = draft.trim().slice(0, 60);
    setDraft('');
    if (!name || full || value.some((v) => v.toLowerCase() === name.toLowerCase())) return;
    onChange([...value, name]);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{STRINGS.intake.accessories}</Label>
      {value.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {value.map((name) => (
            <li
              key={name}
              className="inline-flex items-center gap-1 rounded-full border bg-secondary py-0.5 pr-0.5 pl-3 text-sm"
            >
              {name}
              <button
                type="button"
                className="inline-flex size-8 items-center justify-center rounded-full hover:bg-muted"
                aria-label={fmt(STRINGS.intake.removeAccessory, { name })}
                onClick={() => onChange(value.filter((v) => v !== name))}
              >
                <X aria-hidden className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex gap-2">
        <Input
          id={id}
          className="h-11"
          value={draft}
          disabled={full}
          maxLength={60}
          aria-describedby={`${id}-hint`}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ',') return;
            // Enter with nothing typed moves on to the next field, like the other inputs.
            if (event.key === 'Enter' && !draft.trim()) return;
            event.preventDefault();
            add();
          }}
          onBlur={add}
        />
        <Button type="button" variant="outline" className="h-11" disabled={full} onClick={add}>
          {STRINGS.intake.addAccessory}
        </Button>
      </div>
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {STRINGS.intake.accessoriesHint}
      </p>
    </div>
  );
}
