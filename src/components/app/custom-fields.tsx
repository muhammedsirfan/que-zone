'use client';

import type { UseFormRegisterReturn } from 'react-hook-form';
import { CheckboxRow, describedBy, FormRow, NativeSelect } from '@/components/app/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { FieldDefinition } from '@/shared/schemas/fields';

/**
 * The inputs for a business's own fields. `field(key)` registers one (as `customFields.<key>` on the
 * intake form); `errors` holds the message per key, from the same schema the server uses.
 */
export function CustomFieldInputs({
  definitions,
  field,
  errors,
}: {
  definitions: FieldDefinition[];
  field: (key: string) => UseFormRegisterReturn;
  errors: Record<string, string>;
}) {
  return (
    <>
      {definitions.map((definition) => {
        const id = `custom-${definition.key}`;
        const error = errors[definition.key];
        if (definition.type === 'boolean') {
          return <CheckboxRow key={definition.id} label={definition.label} {...field(definition.key)} />;
        }
        return (
          <FormRow
            key={definition.id}
            id={id}
            label={definition.label}
            error={error}
            required={definition.isRequired}
          >
            {definition.type === 'select' ? (
              <NativeSelect
                aria-required={definition.isRequired}
                {...describedBy(id, error)}
                {...field(definition.key)}
              >
                <option value="" />
                {definition.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </NativeSelect>
            ) : definition.type === 'text' ? (
              <Textarea
                aria-required={definition.isRequired}
                {...describedBy(id, error)}
                {...field(definition.key)}
              />
            ) : (
              <Input
                type={definition.type === 'number' ? 'number' : 'date'}
                inputMode={definition.type === 'number' ? 'decimal' : undefined}
                step={definition.type === 'number' ? 'any' : undefined}
                className="h-11"
                aria-required={definition.isRequired}
                {...describedBy(id, error)}
                {...field(definition.key)}
              />
            )}
          </FormRow>
        );
      })}
    </>
  );
}
