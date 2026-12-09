import { cn } from 'cn';
import { Check } from 'lucide-react';
import type { Stage } from '@/server/services/workflow';
import { fmt } from '@/shared/strings/en';
import { getStrings } from '@/server/auth/words';

type State = 'done' | 'current' | 'ahead' | 'skipped';

/**
 * Where an item is on its way from intake to handover. Stages come from the database. A step before the
 * current one that the ticket never entered (for example repair after a rejected estimate) is "skipped".
 */
function states(steps: Stage[], currentKey: string, closed: boolean, visited?: Set<string>): State[] {
  const currentIndex = steps.findIndex((s) => s.key === currentKey);
  return steps.map((step, index) => {
    if (index === currentIndex) return closed ? 'done' : 'current';
    if (index > currentIndex) return 'ahead';
    return visited && !visited.has(step.name) ? 'skipped' : 'done';
  });
}

const BAR: Record<State, string> = {
  done: 'bg-success',
  current: 'bg-primary',
  ahead: 'bg-border',
  skipped: 'bg-border',
};

/** The small version for lists: coloured segments only; the stage name is written next to it. */
export function StageBar({
  steps,
  currentKey,
  closed,
}: {
  steps: Stage[];
  currentKey: string;
  closed: boolean;
}) {
  return (
    <span aria-hidden className="flex gap-1">
      {states(steps, currentKey, closed).map((state, index) => (
        <span key={steps[index]!.id} className={cn('h-1.5 flex-1 rounded-full', BAR[state])} />
      ))}
    </span>
  );
}

export async function StageTrack({
  steps,
  currentKey,
  closed,
  visited,
}: {
  steps: Stage[];
  currentKey: string;
  closed: boolean;
  visited: Set<string>;
}) {
  const STRINGS = await getStrings();
  const all = states(steps, currentKey, closed, visited);
  const currentIndex = steps.findIndex((s) => s.key === currentKey);
  const current = steps[currentIndex];

  return (
    <div>
      {current ? (
        <p className="mb-2 font-medium sm:sr-only">
          {fmt(STRINGS.progress.stepOf, { n: currentIndex + 1, total: steps.length, name: current.name })}
        </p>
      ) : null}
      <ol aria-label={STRINGS.progress.label} className="flex gap-1 sm:gap-0">
        {steps.map((step, index) => {
          const state = all[index]!;
          return (
            <li
              key={step.id}
              aria-current={state === 'current' ? 'step' : undefined}
              className="relative flex flex-1 flex-col items-center gap-1.5 text-center"
            >
              {/* Phone: a segment. Larger screens: a numbered circle joined by a line, with its name. */}
              <span aria-hidden className={cn('h-2 w-full rounded-full sm:hidden', BAR[state])} />
              {index > 0 ? (
                <span
                  aria-hidden
                  className={cn(
                    'absolute top-4 right-1/2 hidden h-0.5 w-full sm:block',
                    state === 'ahead' ? 'bg-border' : 'bg-success',
                  )}
                />
              ) : null}
              <span
                aria-hidden
                className={cn(
                  'relative z-10 hidden size-8 items-center justify-center rounded-full border-2 bg-card text-sm font-semibold sm:flex',
                  state === 'done' && 'border-success bg-success text-white',
                  state === 'current' && 'border-primary bg-primary text-white ring-4 ring-primary/20',
                  state === 'ahead' && 'text-muted-foreground',
                  state === 'skipped' && 'border-dashed text-muted-foreground',
                )}
              >
                {state === 'done' ? <Check className="size-4" /> : index + 1}
              </span>
              <span
                className={cn(
                  'sr-only text-xs sm:not-sr-only',
                  state === 'current' ? 'font-semibold' : 'text-muted-foreground',
                )}
              >
                {step.name}
                {state === 'ahead' ? null : <span className="sr-only">{STRINGS.progress[state]}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
