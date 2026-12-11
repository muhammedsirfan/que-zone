'use client';

import { cn } from 'cn';
import { Label } from '@/components/ui/label';
import { useFill, useStrings } from './vocabulary';

/**
 * A labelled control with its error message. The control must use `id` and `aria-describedby`.
 * `required` puts a red star after the label; the control itself should carry `required` or `aria-required`.
 */
export function FormRow({
  id,
  label,
  error,
  required,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  const fill = useFill();
  return (
    <div className="flex flex-col gap-1.5">
      {/* The star sits outside the label, so the field's name stays the label alone. */}
      <div className="flex items-center gap-1">
        <Label htmlFor={id}>{label}</Label>
        {required ? <RequiredMark /> : null}
      </div>
      {children}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {fill(error)}
        </p>
      ) : null}
    </div>
  );
}

/** The red star after the label of a field that must be filled in. Screen readers hear "required" from the control. */
export function RequiredMark() {
  const STRINGS = useStrings();
  return (
    <span aria-hidden className="text-sm leading-none font-bold text-destructive">
      {STRINGS.common.requiredMark}
    </span>
  );
}

/** One line above a form: what the red star means. */
export function RequiredHint() {
  const STRINGS = useStrings();
  return (
    <p className="mb-4 text-sm text-muted-foreground">
      {STRINGS.common.requiredHintBefore} <RequiredMark /> {STRINGS.common.requiredHintAfter}
    </p>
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
