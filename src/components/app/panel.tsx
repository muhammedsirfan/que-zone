import { cn } from 'cn';
import { PageHeader } from './page-header';

/** A titled block of related information. */
export function Panel({
  title,
  className,
  children,
}: {
  title?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn('rounded-xl border bg-card p-4 shadow-xs sm:p-6', className)}>
      {title ? <h2 className="mb-4 text-base font-medium">{title}</h2> : null}
      {children}
    </section>
  );
}

/** A page title alone; pages with a purpose line or actions use `PageHeader` directly. */
export function PageTitle({ children }: { children: React.ReactNode }) {
  return <PageHeader title={children} />;
}
