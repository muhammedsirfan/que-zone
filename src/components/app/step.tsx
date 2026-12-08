import { Panel } from './panel';

/** One numbered step of a form that is filled in order. */
export function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <Panel>
      <fieldset className="flex flex-col gap-4">
        <legend className="contents">
          <span className="flex items-center gap-3 text-lg font-semibold">
            <span
              aria-hidden
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-sm text-primary-foreground"
            >
              {n}
            </span>
            {title}
          </span>
        </legend>
        {children}
      </fieldset>
    </Panel>
  );
}
