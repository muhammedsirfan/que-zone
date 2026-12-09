'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { removeLogo, updateSettings, uploadLogo } from '@/server/services/tenancy';

export async function saveSettingsAction(input: unknown) {
  const actor = await getActorContext();
  const result = await toActionResult(() => updateSettings(actor, input));
  if (result.ok) revalidatePath('/', 'layout');
  return result;
}

/** The file arrives as form data; the service checks its real type and size. */
export async function uploadLogoAction(data: FormData) {
  const actor = await getActorContext();
  const file = data.get('logo');
  const result = await toActionResult(async () => {
    const bytes = file instanceof File ? new Uint8Array(await file.arrayBuffer()) : new Uint8Array();
    await uploadLogo(actor, bytes);
  });
  if (result.ok) revalidatePath('/', 'layout');
  return result;
}

export async function removeLogoAction() {
  const actor = await getActorContext();
  const result = await toActionResult(() => removeLogo(actor));
  if (result.ok) revalidatePath('/', 'layout');
  return result;
}
