import { Panel } from './panel';

/** One numbered step of a form that is filled in order. */
export function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <Panel className="p-0 sm:p-0">
      <fieldset className="flex flex-col">
        <legend className="contents">
          <span className="flex items-center gap-3 border-b bg-muted/40 px-4 py-4 text-base font-semibold tracking-tight sm:px-6">
            <span
              aria-hidden
              className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm text-primary-foreground"
            >
              {n}
            </span>
            {title}
          </span>
        </legend>
        <div className="flex flex-col gap-5 p-4 sm:p-6">{children}</div>
      </fieldset>
    </Panel>
  );
}
