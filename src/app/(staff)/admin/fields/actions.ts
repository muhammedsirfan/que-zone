'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { archiveField, createField, restoreField, updateField } from '@/server/services/fields';

/** Creates a field, or changes it when `id` is given. */
export async function saveFieldAction(input: { id?: string } & Record<string, unknown>) {
  const actor = await getActorContext();
  const { id, ...values } = input;
  const result = await toActionResult(() =>
    id ? updateField(actor, String(id), values) : createField(actor, values),
  );
  if (result.ok) revalidatePath('/admin/fields');
  return result;
}

export async function setFieldActiveAction(id: string, active: boolean) {
  const actor = await getActorContext();
  const result = await toActionResult(() => (active ? restoreField(actor, id) : archiveField(actor, id)));
  if (result.ok) revalidatePath('/admin/fields');
  return result;
}
