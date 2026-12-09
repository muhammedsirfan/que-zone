import type { LabelField } from '@/shared/domain/enums';

/** The printed lines of a label: the chosen fields in order, skipping those with no value. */
export function labelLines(
  fields: readonly LabelField[],
  values: Record<LabelField, string | null>,
): string[] {
  return fields.flatMap((field) => (values[field] ? [values[field]] : []));
}
