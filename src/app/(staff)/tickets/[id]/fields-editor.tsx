'use client';

import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { CustomFieldInputs } from '@/components/app/custom-fields';
import { ErrorText } from '@/components/app/form';
import { useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { buildValuesSchema, type FieldDefinition, type FieldValue } from '@/shared/schemas/fields';
import { updateFieldsAction } from './item-actions';

/** Corrects the business's own fields after intake (PLAN Q57, Q75). */
export function FieldsEditor({
  ticketId,
  version,
  definitions,
  values,
}: {
  ticketId: string;
  version: number;
  definitions: FieldDefinition[];
  values: Record<string, FieldValue>;
}) {
  const STRINGS = useStrings();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const form = useForm<{ customFields: Record<string, unknown> }>({
    defaultValues: {
      customFields: Object.fromEntries(
        definitions.map((d) => [
          d.key,
          d.type === 'boolean' ? values[d.key] === true : String(values[d.key] ?? ''),
        ]),
      ),
    },
  });

  const submit = form.handleSubmit(async ({ customFields }) => {
    const checked = buildValuesSchema(definitions).safeParse(customFields);
    if (!checked.success) {
      setFieldErrors(Object.fromEntries(checked.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setFieldErrors({});
    const result = await updateFieldsAction({
      ticketId,
      expectedVersion: version,
      customFields: checked.data,
    });
    if (!result.ok) return setError(result.error);
    setError(undefined);
    setOpen(false);
  });

  if (!open) {
    return (
      <Button type="button" variant="outline" className="mt-3 h-11" onClick={() => setOpen(true)}>
        <Pencil aria-hidden className="size-4" />
        {STRINGS.items.editFields}
      </Button>
    );
  }
  return (
    <form onSubmit={submit} noValidate className="mt-4 flex flex-col gap-4 border-t pt-4">
      <CustomFieldInputs
        definitions={definitions}
        field={(key) => form.register(`customFields.${key}`)}
        errors={fieldErrors}
      />
      <ErrorText message={error} />
      <div className="flex gap-2">
        <Button type="submit" className="h-11" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? STRINGS.common.saving : STRINGS.common.save}
        </Button>
        <Button type="button" variant="outline" className="h-11" onClick={() => setOpen(false)}>
          {STRINGS.common.cancel}
        </Button>
      </div>
    </form>
  );
}
