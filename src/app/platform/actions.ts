'use server';

import { revalidatePath } from 'next/cache';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { toActionResult } from '@/server/lib/action-result';
import { createBusinessWithAdmin } from '@/server/services/tenancy';

export async function createBusinessAction(input: unknown) {
  const { context } = await requirePlatformAdmin();
  const result = await toActionResult(() => createBusinessWithAdmin(context, input));
  if (result.ok) revalidatePath('/platform');
  return result;
}
