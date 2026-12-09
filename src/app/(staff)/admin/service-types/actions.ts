'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { setServiceTypePreset } from '@/server/services/labels';
import { updateServiceType } from '@/server/services/tenancy';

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
