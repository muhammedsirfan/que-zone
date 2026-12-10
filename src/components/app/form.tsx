'use client';

import { cn } from 'cn';
import { Label } from '@/components/ui/label';
import { useFill } from './vocabulary';

/** A labelled control with its error message. The control must use `id` and `aria-describedby`. */
export function FormRow({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  const fill = useFill();
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {fill(error)}
        </p>
      ) : null}
    </div>
  );
}

export const describedBy = (id: string, error?: string) => ({
  id,
  'aria-invalid': !!error,
  'aria-describedby': error ? `${id}-error` : undefined,
});

/** The native select: best behaviour on phones. */
export function NativeSelect({ className, ...props }: React.ComponentProps<'select'>) {
  return (
    <select
      className={cn(
        'h-11 w-full rounded-lg border border-input bg-card px-3 shadow-card text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm',
        className,
      )}
      {...props}
    />
  );
}

export function CheckboxRow({ label, ...props }: React.ComponentProps<'input'> & { label: string }) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <input type="checkbox" className="size-5" {...props} />
      {label}
    </label>
  );
}

export function ErrorText({ message }: { message?: string }) {
  const fill = useFill();
  return message ? (
    <p role="alert" className="text-sm text-destructive">
      {fill(message)}
    </p>
  ) : null;
}
