'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, useTransition } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { ErrorText } from '@/components/app/form';
import { ItemFields } from '@/components/app/item-fields';
import { useStrings } from '@/components/app/vocabulary';
import { Button } from '@/components/ui/button';
import { itemTitle } from '@/shared/domain/items';
import { ItemSchema, MAX_ITEMS, type ItemData, type ItemInput } from '@/shared/schemas/tickets';
import { fmt } from '@/shared/strings/en';
import { addItemAction, removeItemAction, updateItemAction } from './item-actions';

export interface PanelItem {
  id: string;
  itemType: string;
  brand: string | null;
  model: string | null;
  identifier: string | null;
  accessories: string[];
  conditionNotes: string | null;
  problem: string | null;
}

const toInput = (item: PanelItem): ItemInput => ({
  itemType: item.itemType,
  brand: item.brand ?? '',
  model: item.model ?? '',
  identifier: item.identifier ?? '',
  accessories: item.accessories,
  conditionNotes: item.conditionNotes ?? '',
  problem: item.problem ?? '',
});

function ItemEditor({
  idPrefix,
  initial,
  identifierLabel,
  onSave,
  onCancel,
  problemRequired,
}: {
  idPrefix: string;
  problemRequired: boolean;
  initial: ItemInput;
  identifierLabel: string;
  onSave: (item: ItemData) => Promise<string | undefined>;
  onCancel: () => void;
}) {
  const STRINGS = useStrings();
  const [error, setError] = useState<string>();
  const form = useForm<ItemInput, unknown, ItemData>({
    resolver: zodResolver(ItemSchema),
    defaultValues: initial,
  });
  const errors = form.formState.errors;
  const submit = form.handleSubmit(async (item) => setError(await onSave(item)));
  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Controller
        control={form.control}
        name="accessories"
        render={({ field: chips }) => (
          <ItemFields
            idPrefix={idPrefix}
            field={(name) => form.register(name)}
            errors={{ itemType: errors.itemType?.message, problem: errors.problem?.message }}
            identifierLabel={identifierLabel}
            accessories={{ value: chips.value ?? [], onChange: chips.onChange }}
            problemRequired={problemRequired}
          />
        )}
      />
      <ErrorText message={error} />
      <div className="flex gap-2">
        <Button type="submit" className="h-11" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? STRINGS.common.saving : STRINGS.common.save}
        </Button>
        <Button type="button" variant="outline" className="h-11" onClick={onCancel}>
          {STRINGS.common.cancel}
        </Button>
      </div>
    </form>
  );
}

function ItemView({ item, identifierLabel }: { item: PanelItem; identifierLabel: string }) {
  const STRINGS = useStrings();
  const rows: [string, string | null][] = [
    [identifierLabel, item.identifier],
    [STRINGS.tickets.condition, item.conditionNotes],
    [STRINGS.tickets.problem, item.problem],
  ];
  return (
    <>
      <p className="font-medium">{itemTitle(item)}</p>
      {item.accessories.length > 0 ? (
        <ul aria-label={STRINGS.items.accessories} className="mt-2 flex flex-wrap gap-1.5">
          {item.accessories.map((name) => (
            <li key={name} className="rounded-full border bg-secondary px-2.5 py-0.5 text-xs">
              {name}
            </li>
          ))}
        </ul>
      ) : null}
      <dl className="mt-2 grid grid-cols-[7rem_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        {rows
          .filter(([, value]) => value)
          .map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="min-w-0 break-words whitespace-pre-wrap">{value}</dd>
            </div>
          ))}
      </dl>
    </>
  );
}

/** The items of a ticket. Staff with `ticket.update` correct them until Repair starts (PLAN Q61). */
export function ItemsPanel({
  ticketId,
  version,
  items,
  identifierLabel,
  canEdit,
  canRemove,
  locked,
}: {
  ticketId: string;
  version: number;
  items: PanelItem[];
  identifierLabel: string;
  canEdit: boolean;
  canRemove: boolean;
  /** Show why editing is over: the person could edit, but the step no longer allows it. */
  locked: boolean;
}) {
  const STRINGS = useStrings();
  const [editing, setEditing] = useState<string | 'new' | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  async function save(work: Promise<{ ok: true } | { ok: false; error: string }>) {
    const result = await work;
    if (!result.ok) return result.error;
    setEditing(null);
    return undefined;
  }

  function remove(itemId: string) {
    startTransition(async () => {
      const result = await removeItemAction({ ticketId, expectedVersion: version, itemId });
      setConfirming(null);
      setError(result.ok ? undefined : result.error);
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <ol className="flex flex-col gap-3">
        {items.map((item, index) => {
          const n = index + 1;
          return (
            <li key={item.id} className="rounded-xl border p-4">
              <div className="mb-1 flex min-h-11 flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-muted-foreground">
                  {fmt(STRINGS.intake.itemHeading, { n })}
                </h3>
                {canEdit && editing !== item.id ? (
                  <div className="flex gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-11"
                      aria-label={fmt(STRINGS.items.editOf, { n })}
                      onClick={() => setEditing(item.id)}
                    >
                      <Pencil aria-hidden className="size-4" />
                      {STRINGS.items.edit}
                    </Button>
                    {canRemove && items.length > 1 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        className="h-11"
                        aria-label={fmt(STRINGS.intake.removeItem, { n })}
                        onClick={() => setConfirming(item.id)}
                      >
                        <Trash2 aria-hidden className="size-4" />
                        {STRINGS.items.remove}
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>
              {confirming === item.id ? (
                <div
                  role="alertdialog"
                  className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-muted p-3"
                >
                  <p className="font-medium">{fmt(STRINGS.items.confirmRemove, { n })}</p>
                  <Button
                    type="button"
                    variant="destructive"
                    className="h-11"
                    disabled={pending}
                    onClick={() => remove(item.id)}
                  >
                    {STRINGS.common.yes}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11"
                    onClick={() => setConfirming(null)}
                  >
                    {STRINGS.common.no}
                  </Button>
                </div>
              ) : null}
              {editing === item.id ? (
                <ItemEditor
                  idPrefix={`edit-${index}`}
                  initial={toInput(item)}
                  problemRequired={index === 0}
                  identifierLabel={identifierLabel}
                  onCancel={() => setEditing(null)}
                  onSave={(data) =>
                    save(
                      updateItemAction({ ticketId, expectedVersion: version, itemId: item.id, item: data }),
                    )
                  }
                />
              ) : (
                <ItemView item={item} identifierLabel={identifierLabel} />
              )}
            </li>
          );
        })}
      </ol>
      {editing === 'new' ? (
        <div className="rounded-xl border p-4">
          <h3 className="mb-3 text-sm font-semibold text-muted-foreground">
            {fmt(STRINGS.intake.itemHeading, { n: items.length + 1 })}
          </h3>
          <ItemEditor
            idPrefix="new-item"
            initial={{ itemType: '', accessories: [] }}
            problemRequired={false}
            identifierLabel={identifierLabel}
            onCancel={() => setEditing(null)}
            onSave={(data) => save(addItemAction({ ticketId, expectedVersion: version, item: data }))}
          />
        </div>
      ) : canEdit && items.length < MAX_ITEMS ? (
        <Button type="button" variant="outline" className="h-11 self-start" onClick={() => setEditing('new')}>
          <Plus aria-hidden className="size-4" />
          {STRINGS.items.add}
        </Button>
      ) : null}
      {locked ? <p className="text-sm text-muted-foreground">{STRINGS.items.locked}</p> : null}
      <ErrorText message={error} />
    </div>
  );
}
