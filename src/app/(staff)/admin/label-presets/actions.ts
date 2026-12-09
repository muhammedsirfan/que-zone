'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { upsertPreset } from '@/server/services/labels';

export async function savePresetAction(input: unknown) {
  const actor = await getActorContext();
  const result = await toActionResult(() => upsertPreset(actor, input));
  if (result.ok) revalidatePath('/admin/label-presets');
  return result;
}
