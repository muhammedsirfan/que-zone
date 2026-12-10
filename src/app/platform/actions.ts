'use server';

import { revalidatePath } from 'next/cache';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { toActionResult } from '@/server/lib/action-result';
import { createBusinessWithAdmin, newSignInLink } from '@/server/services/tenancy';

export async function createBusinessAction(input: Record<string, unknown>) {
  const { context } = await requirePlatformAdmin();
  // The plan and band come from one select as `planId:bandId`.
  const [planId, bandId] = String(input.planBand ?? '').split(':');
  const result = await toActionResult(() => createBusinessWithAdmin(context, { ...input, planId, bandId }));
  if (result.ok) revalidatePath('/platform');
  return result;
}

/** A fresh "set your password" link for a company's first admin, optionally emailed (M33). */
export async function newSignInLinkAction(businessId: string, email: boolean) {
  const { context } = await requirePlatformAdmin();
  return toActionResult(() => newSignInLink(context, businessId, { email }));
}
