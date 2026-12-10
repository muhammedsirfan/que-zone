import Form from 'next/form';
import Link from 'next/link';
import { CheckboxRow, FormRow, NativeSelect } from '@/components/app/form';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { TicketFilter } from '@/shared/schemas/search';
import { getStrings } from '@/server/auth/words';

/** A plain GET form: the filters live in the address, so a list can be bookmarked or shared. */
export async function SearchForm({
  filter,
  stages,
  technicians,
  openFilters = true,
}: {
  filter: TicketFilter;
  /** False when the address is one of the quick lists, so the box stays closed. */
  openFilters?: boolean;
  stages: { key: string; name: string }[];
  /** Null when this person only sees their own tickets. */
  technicians: { userId: string; displayName: string }[] | null;
}) {
  const STRINGS = await getStrings();
  const { q, before: _page, view, ...rest } = filter;
  const filtering = Object.keys(rest).length > 0;

  return (
    // The key resets the fields when the address changes, for example through "Show all".
    <Form key={JSON.stringify(filter)} action="/tickets" className="mb-4 flex flex-col gap-3">
      {view ? <input type="hidden" name="view" value={view} /> : null}
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <FormRow id="q" label={STRINGS.search.label}>
            <Input id="q" name="q" type="search" defaultValue={q} maxLength={40} className="h-11" />
          </FormRow>
        </div>
        <Button type="submit" className="h-11">
          {STRINGS.common.search}
        </Button>
      </div>

      <details open={filtering && openFilters} className="rounded-2xl border bg-card shadow-sm px-4">
        <summary className="min-h-11 content-center font-medium">{STRINGS.search.filters}</summary>
        <div className="grid gap-3 pb-4 sm:grid-cols-2">
          <FormRow id="stage" label={STRINGS.search.stage}>
            <NativeSelect id="stage" name="stage" defaultValue={filter.stage ?? ''}>
              <option value="">{STRINGS.search.anyStage}</option>
              {stages.map((stage) => (
                <option key={stage.key} value={stage.key}>
                  {stage.name}
                </option>
              ))}
            </NativeSelect>
          </FormRow>
          {technicians ? (
            <FormRow id="technician" label={STRINGS.search.technician}>
              <NativeSelect id="technician" name="technician" defaultValue={filter.technician ?? ''}>
                <option value="">{STRINGS.search.anyone}</option>
                {technicians.map((t) => (
                  <option key={t.userId} value={t.userId}>
                    {t.displayName}
                  </option>
                ))}
              </NativeSelect>
            </FormRow>
          ) : null}
          <FormRow id="from" label={STRINGS.search.from}>
            <Input id="from" name="from" type="date" defaultValue={filter.from} className="h-11" />
          </FormRow>
          <FormRow id="to" label={STRINGS.search.to}>
            <Input id="to" name="to" type="date" defaultValue={filter.to} className="h-11" />
          </FormRow>
          <div className="sm:col-span-2 sm:flex sm:gap-6">
            <CheckboxRow name="open" label={STRINGS.search.open} defaultChecked={filter.open} />
            <CheckboxRow name="hold" label={STRINGS.search.onHold} defaultChecked={filter.hold} />
            <CheckboxRow name="parts" label={STRINGS.search.parts} defaultChecked={filter.parts} />
            <CheckboxRow name="overdue" label={STRINGS.search.overdue} defaultChecked={filter.overdue} />
            {technicians ? (
              <CheckboxRow
                name="unassigned"
                label={STRINGS.search.unassigned}
                defaultChecked={filter.unassigned}
              />
            ) : null}
          </div>
        </div>
      </details>

      {filtering || q ? (
        <Link href="/tickets" className="min-h-11 content-center self-start text-primary underline">
          {STRINGS.search.clear}
        </Link>
      ) : null}
    </Form>
  );
}
