import { cn } from 'cn';
import { PageHeader } from './page-header';

/** A titled block of related information. `actions` sit at the right of the title. */
export function Panel({
  title,
  description,
  actions,
  className,
  id,
  children,
}: {
  id?: string;
  title?: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={cn('rounded-2xl border bg-card p-5 shadow-card sm:p-6', className)}>
      {title ? (
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold">{title}</h2>
            {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      {children}
    </section>
  );
}

/**
 * One part of a settings form on a computer: what it is about on the left, the fields in a card on the right.
 * On a phone the two stack.
 */
export function FormSection({
  title,
  description,
  children,
  className,
}: {
  title: string;
  description?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn('grid gap-4 lg:grid-cols-[minmax(0,18rem)_minmax(0,1fr)] lg:gap-10', className)}>
      <div className="lg:pt-5">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <div className="flex min-w-0 flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card sm:p-6">
        {children}
      </div>
    </section>
  );
}

/** A page title alone; pages with a purpose line or actions use `PageHeader` directly. */
export function PageTitle({ children }: { children: React.ReactNode }) {
  return <PageHeader title={children} />;
}
