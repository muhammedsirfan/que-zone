'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { ErrorText } from '@/components/app/form';
import { useStrings } from '@/components/app/vocabulary';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { fmt } from '@/shared/strings/en';
import { setDefaultPresetAction } from '../admin/label-presets/actions';

type Preset = { id: string; name: string; widthMm: number; heightMm: number; isDefault: boolean };

/**
 * Setup step 3 (Q158): pick the label size in use. Choosing one, even the one already in use, ticks the step.
 * The full label designer stays in Admin, Labels.
 */
export function LabelStep({ presets }: { presets: Preset[] }) {
  const STRINGS = useStrings();
  const text = STRINGS.welcome;
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  function use(id: string) {
    start(async () => {
      const result = await setDefaultPresetAction(id);
      setError(result.ok ? undefined : result.error.message);
      if (result.ok) toast.success(text.labelUsed);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">{text.labelIntro}</p>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {presets.map((preset) => (
          <li
            key={preset.id}
            className={`flex flex-col gap-3 rounded-xl border p-4 ${preset.isDefault ? 'border-primary' : ''}`}
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold">{preset.name}</span>
              {preset.isDefault ? <Badge variant="secondary">{text.labelInUse}</Badge> : null}
            </div>
            <span className="text-sm text-muted-foreground">
              {fmt(text.labelSize, { width: preset.widthMm, height: preset.heightMm })}
            </span>
            <Button
              type="button"
              variant={preset.isDefault ? 'outline' : 'default'}
              className="h-11 self-start"
              disabled={pending}
              aria-label={`${text.labelUse}: ${preset.name}`}
              onClick={() => use(preset.id)}
            >
              {text.labelUse}
            </Button>
          </li>
        ))}
      </ul>
      <ErrorText message={error} />
      <Link href="/admin/label-presets" className="min-h-11 content-center self-start text-sm underline">
        {text.labelDesign}
      </Link>
    </div>
  );
}
