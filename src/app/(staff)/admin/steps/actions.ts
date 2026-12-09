'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { renameSteps } from '@/server/services/workflow';

export async function renameStepsAction(serviceTypeId: string, input: unknown) {
  const actor = await getActorContext();
  const result = await toActionResult(() => renameSteps(actor, serviceTypeId, input));
  if (result.ok) {
    revalidatePath('/admin/steps');
    revalidatePath('/tickets', 'layout');
  }
  return result;
}
