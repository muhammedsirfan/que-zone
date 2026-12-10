'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { toActionResult } from '@/server/lib/action-result';
import * as billing from '@/server/services/billing';

/** Platform billing controls (spec §8 Company detail, Plans). Each is bound to a company on the server. */
const ID = z.uuid();

async function run<T>(
  work: (platform: Awaited<ReturnType<typeof requirePlatformAdmin>>['context']) => Promise<T>,
) {
  const { context } = await requirePlatformAdmin();
  const result = await toActionResult(() => work(context));
  if (result.ok) revalidatePath('/platform', 'layout');
  return result;
}

/** `planId:bandId` from one select. */
const planAndBand = (input: Record<string, string>) => {
  const [planId, bandId] = (input.planBand ?? '').split(':');
  return { ...input, planId, bandId };
};

export async function startSubscriptionAction(businessId: string, input: Record<string, string>) {
  return run((p) => billing.startSubscription(p, ID.parse(businessId), planAndBand(input)));
}
export async function changePlanAction(businessId: string, input: Record<string, string>) {
  return run((p) => billing.changePlan(p, ID.parse(businessId), planAndBand(input)));
}
export async function extendTrialAction(businessId: string, input: Record<string, string>) {
  return run((p) => billing.extendTrial(p, ID.parse(businessId), input));
}
export async function suspendAction(businessId: string) {
  return run((p) => billing.suspend(p, ID.parse(businessId)));
}
export async function reactivateAction(businessId: string) {
  return run((p) => billing.reactivate(p, ID.parse(businessId)));
}
export async function voiceSettingsAction(businessId: string, input: Record<string, string>) {
  return run((p) => billing.setVoiceSettings(p, ID.parse(businessId), input));
}
export async function platformTopUpAction(businessId: string, input: Record<string, string>) {
  return run((p) => billing.topUpByPlatform(p, ID.parse(businessId), input));
}
export async function runBillingAction(businessId: string) {
  return run((p) => billing.runBilling(p, ID.parse(businessId)));
}
export async function markPaidAction(invoiceId: string) {
  return run((p) => billing.markInvoicePaid(p, ID.parse(invoiceId)));
}
export async function savePlanAction(planId: string, input: Record<string, string>) {
  return run((p) => billing.savePlan(p, { ...input, id: planId }));
}
export async function saveBandAction(planId: string, bandId: string | null, input: Record<string, string>) {
  return run((p) => billing.saveBand(p, { ...input, planId, id: bandId ?? undefined }));
}
