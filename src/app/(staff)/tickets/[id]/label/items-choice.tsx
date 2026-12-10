'use client';

import { useRef } from 'react';
import { fmt } from '@/shared/strings/en';
import { useStrings } from '@/components/app/vocabulary';

/**
 * One tick per item; sent as one `items=1,3` value so the address stays short. Nothing ticked means
 * every item.
 */
export function ItemsChoice({ count, chosen }: { count: number; chosen: Set<string> }) {
  const STRINGS = useStrings();
  const hidden = useRef<HTMLInputElement>(null);
  const all = chosen.size === 0;

  function update(form: HTMLFormElement | null) {
    if (!form || !hidden.current) return;
    const ticked = [...form.querySelectorAll<HTMLInputElement>('input[data-item]:checked')].map(
      (box) => box.dataset.item!,
    );
    hidden.current.value = ticked.length === count ? '' : ticked.join(',');
    hidden.current.disabled = hidden.current.value === '';
  }

  return (
    <div className="flex flex-wrap gap-x-4">
      <input ref={hidden} type="hidden" name="items" defaultValue={[...chosen].join(',')} disabled={all} />
      {Array.from({ length: count }, (_, index) => String(index + 1)).map((n) => (
        <label key={n} className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-5"
            data-item={n}
            defaultChecked={all || chosen.has(n)}
            onChange={(e) => update(e.currentTarget.form)}
          />
          {fmt(STRINGS.labels.itemOf, { n, total: count })}
        </label>
      ))}
    </div>
  );
}
