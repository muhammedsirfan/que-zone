'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { topUp } from '@/server/services/billing';

export async function topUpAction(input: Record<string, string>) {
  const actor = await getActorContext();
  const result = await toActionResult(() => topUp(actor, input));
  if (result.ok) revalidatePath('/admin/billing');
  return result;
}
