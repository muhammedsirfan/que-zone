import { cn } from 'cn';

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
    <section className={cn('rounded-xl border bg-card p-4 shadow-sm sm:p-6', className)}>
      {title ? <h2 className="mb-4 text-base font-semibold tracking-tight">{title}</h2> : null}
      {children}
    </section>
  );
}

export function PageTitle({ children }: { children: React.ReactNode }) {
  return <h1 className="mb-5 text-2xl font-semibold tracking-tight sm:text-3xl">{children}</h1>;
}
