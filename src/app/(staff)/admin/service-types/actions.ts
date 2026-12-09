'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { setServiceTypePreset } from '@/server/services/labels';
import {
  addServiceType,
  archiveServiceType,
  restoreServiceType,
  updateServiceType,
} from '@/server/services/tenancy';

export async function saveServiceTypeAction(input: {
  id: string;
  name: string;
  itemIdentifierLabel: string;
  labelPresetId: string;
}) {
  const actor = await getActorContext();
  const result = await toActionResult(async () => {
    await updateServiceType(actor, input);
    await setServiceTypePreset(actor, { serviceTypeId: input.id, labelPresetId: input.labelPresetId });
  });
  if (result.ok) revalidatePath('/admin/service-types');
  return result;
}

export async function addServiceTypeAction(input: unknown) {
  const actor = await getActorContext();
  const result = await toActionResult(() => addServiceType(actor, input));
  if (result.ok) revalidatePath('/admin/service-types');
  return result;
}

export async function setServiceTypeActiveAction(id: string, active: boolean) {
  const actor = await getActorContext();
  const result = await toActionResult(() =>
    active ? restoreServiceType(actor, id) : archiveServiceType(actor, id),
  );
  if (result.ok) revalidatePath('/admin/service-types');
  return result;
}
