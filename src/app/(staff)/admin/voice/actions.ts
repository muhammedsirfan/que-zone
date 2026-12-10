'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { saveVoiceSettings } from '@/server/services/tenancy';
import { createApiKey, revokeApiKey, simulateCall } from '@/server/services/voice';

const PATH = '/admin/voice';

export async function saveVoiceSettingsAction(input: Record<string, string>) {
  const actor = await getActorContext();
  const result = await toActionResult(() => saveVoiceSettings(actor, input));
  if (result.ok) revalidatePath(PATH);
  return result;
}

export async function createKeyAction(input: Record<string, string>) {
  const actor = await getActorContext();
  const result = await toActionResult(() => createApiKey(actor, input));
  if (result.ok) revalidatePath(PATH);
  return result;
}

export async function revokeKeyAction(keyId: string) {
  const actor = await getActorContext();
  const result = await toActionResult(() => revokeApiKey(actor, keyId));
  if (result.ok) revalidatePath(PATH);
  return result;
}

export async function simulateCallAction(input: Record<string, string>) {
  const actor = await getActorContext();
  const result = await toActionResult(() => simulateCall(actor, input));
  if (result.ok) revalidatePath(PATH);
  return result;
}
