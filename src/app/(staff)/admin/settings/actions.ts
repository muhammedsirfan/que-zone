'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { updateSettings } from '@/server/services/tenancy';

export async function saveSettingsAction(input: unknown) {
  const actor = await getActorContext();
  const result = await toActionResult(() => updateSettings(actor, input));
  if (result.ok) revalidatePath('/', 'layout');
  return result;
}
