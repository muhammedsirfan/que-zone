'use client';

import type { UseFormRegister } from 'react-hook-form';
import { CheckboxRow, describedBy, FormRow, NativeSelect } from '@/components/app/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { FieldDefinition } from '@/shared/schemas/fields';
import type { IntakeInput } from '@/shared/schemas/tickets';

/**
 * The inputs for a business's own fields. Each one is registered as `customFields.<key>` on the intake
 * form; `errors` holds the message per key, from the same schema the server uses.
 */
export function CustomFieldInputs({
  definitions,
  register,
  errors,
}: {
  definitions: FieldDefinition[];
  register: UseFormRegister<IntakeInput>;
  errors: Record<string, string>;
}) {
  return (
    <>
      {definitions.map((definition) => {
        const name = `customFields.${definition.key}` as const;
        const id = `custom-${definition.key}`;
        const error = errors[definition.key];
        if (definition.type === 'boolean') {
          return <CheckboxRow key={definition.id} label={definition.label} {...register(name)} />;
        }
        return (
          <FormRow key={definition.id} id={id} label={definition.label} error={error}>
            {definition.type === 'select' ? (
              <NativeSelect {...describedBy(id, error)} {...register(name)}>
                <option value="" />
                {definition.options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </NativeSelect>
            ) : definition.type === 'text' ? (
              <Textarea {...describedBy(id, error)} {...register(name)} />
            ) : (
              <Input
                type={definition.type === 'number' ? 'number' : 'date'}
                inputMode={definition.type === 'number' ? 'decimal' : undefined}
                step={definition.type === 'number' ? 'any' : undefined}
                className="h-11"
                {...describedBy(id, error)}
                {...register(name)}
              />
            )}
          </FormRow>
        );
      })}
    </>
  );
}
