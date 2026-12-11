'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { createStaffUser, deactivate, setRole } from '@/server/services/users';

async function run<T>(work: () => Promise<T>) {
  const result = await toActionResult(work);
  if (result.ok) {
    revalidatePath('/admin/users');
    revalidatePath('/welcome');
  }
  return result;
}

export async function createStaffAction(input: unknown) {
  const actor = await getActorContext();
  return run(() => createStaffUser(actor, input));
}

export async function setRoleAction(input: { membershipId: string; roleKey: string }) {
  const actor = await getActorContext();
  return run(() => setRole(actor, input));
}

export async function deactivateAction(input: { membershipId: string }) {
  const actor = await getActorContext();
  return run(() => deactivate(actor, input));
}
