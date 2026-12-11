'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { dismissOnboarding, updateBusinessDetails } from '@/server/services/tenancy';

export async function skipSetupAction() {
  const actor = await getActorContext();
  const result = await toActionResult(() => dismissOnboarding(actor));
  if (result.ok) {
    revalidatePath('/welcome');
    revalidatePath('/dashboard');
  }
  return result;
}

/** Setup step 1: name and contact details only (Q158). */
export async function saveDetailsAction(input: unknown) {
  const actor = await getActorContext();
  const result = await toActionResult(() => updateBusinessDetails(actor, input));
  if (result.ok) revalidatePath('/', 'layout');
  return result;
}
