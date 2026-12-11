'use client';

import type { UseFormRegisterReturn } from 'react-hook-form';
import { describedBy, FormRow } from '@/components/app/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { ItemInput } from '@/shared/schemas/tickets';
import { AccessoryChips } from './accessory-chips';
import { useStrings } from './vocabulary';

type Field = Exclude<keyof ItemInput, 'accessories'>;

/**
 * The inputs for one item, shared by intake and the ticket page. `field` registers a field of this item;
 * `idPrefix` keeps the element ids unique when several items are on one page.
 */
export function ItemFields({
  idPrefix,
  field,
  errors,
  identifierLabel,
  accessories,
  problemRequired,
}: {
  idPrefix: string;
  field: (name: Field) => UseFormRegisterReturn;
  errors: Partial<Record<Field, string>>;
  identifierLabel?: string;
  accessories: { value: string[]; onChange: (next: string[]) => void };
  problemRequired: boolean;
}) {
  const STRINGS = useStrings();
  const id = (name: string) => `${idPrefix}-${name}`;
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 md:grid-cols-3">
        <FormRow id={id('itemType')} label={STRINGS.tickets.itemType} error={errors.itemType} required>
          <Input
            className="h-11"
            aria-required
            {...describedBy(id('itemType'), errors.itemType)}
            {...field('itemType')}
          />
        </FormRow>
        <FormRow id={id('brand')} label={STRINGS.tickets.brand}>
          <Input id={id('brand')} className="h-11" {...field('brand')} />
        </FormRow>
        <FormRow id={id('model')} label={STRINGS.tickets.model}>
          <Input id={id('model')} className="h-11" {...field('model')} />
        </FormRow>
      </div>
      {identifierLabel ? (
        <FormRow id={id('identifier')} label={identifierLabel}>
          <Input id={id('identifier')} className="h-11" autoComplete="off" {...field('identifier')} />
        </FormRow>
      ) : null}
      <AccessoryChips id={id('accessories')} {...accessories} />
      <div className="grid gap-4 md:grid-cols-2">
        <FormRow id={id('conditionNotes')} label={STRINGS.tickets.condition}>
          <Textarea id={id('conditionNotes')} className="min-h-24" {...field('conditionNotes')} />
        </FormRow>
        <FormRow
          id={id('problem')}
          label={problemRequired ? STRINGS.tickets.problem : STRINGS.intake.problemOptional}
          error={errors.problem}
          required={problemRequired}
        >
          <Textarea
            className="min-h-24"
            aria-required={problemRequired}
            {...describedBy(id('problem'), errors.problem)}
            {...field('problem')}
          />
        </FormRow>
      </div>
    </div>
  );
}
