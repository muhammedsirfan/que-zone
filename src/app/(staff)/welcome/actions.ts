'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { dismissOnboarding } from '@/server/services/tenancy';

export async function skipSetupAction() {
  const actor = await getActorContext();
  const result = await toActionResult(() => dismissOnboarding(actor));
  if (result.ok) {
    revalidatePath('/welcome');
    revalidatePath('/dashboard');
  }
  return result;
}
