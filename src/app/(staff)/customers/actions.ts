'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { searchCustomers, updateCustomer } from '@/server/services/customers';

/** A server action (POST), not a ?q= URL: search terms are often phone numbers and URLs get logged. */
export async function searchCustomersAction(q: string) {
  const actor = await getActorContext();
  return toActionResult(() => searchCustomers(actor, { q: String(q).slice(0, 100) }));
}

export async function updateCustomerAction(input: unknown) {
  const actor = await getActorContext();
  const result = await toActionResult(() => updateCustomer(actor, input));
  if (result.ok) revalidatePath('/customers/[id]', 'page');
  return result;
}
