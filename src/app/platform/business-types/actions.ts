'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { requirePlatformAdmin } from '@/server/auth/platform';
import { toActionResult } from '@/server/lib/action-result';
import {
  copyFieldsToCompanies,
  moveBusinessTypeField,
  saveBusinessType,
  saveBusinessTypeField,
  setBusinessTypeActive,
  setBusinessTypeFieldActive,
} from '@/server/services/tenancy';

const ID = z.uuid();

function done() {
  revalidatePath('/platform/business-types', 'layout');
  revalidatePath('/platform/new');
}

export async function saveBusinessTypeAction(input: unknown) {
  const { context } = await requirePlatformAdmin();
  const result = await toActionResult(() => saveBusinessType(context, input));
  if (result.ok) done();
  return result;
}

export async function setBusinessTypeActiveAction(id: string, isActive: boolean) {
  const { context } = await requirePlatformAdmin();
  const result = await toActionResult(() => setBusinessTypeActive(context, ID.parse(id), isActive));
  if (result.ok) done();
  return result;
}

export async function saveBusinessTypeFieldAction(input: unknown) {
  const { context } = await requirePlatformAdmin();
  const result = await toActionResult(() => saveBusinessTypeField(context, input));
  if (result.ok) done();
  return result;
}

export async function setBusinessTypeFieldActiveAction(id: string, isActive: boolean) {
  const { context } = await requirePlatformAdmin();
  const result = await toActionResult(() => setBusinessTypeFieldActive(context, ID.parse(id), isActive));
  if (result.ok) done();
  return result;
}

export async function moveBusinessTypeFieldAction(id: string, direction: 'up' | 'down') {
  const { context } = await requirePlatformAdmin();
  const result = await toActionResult(() =>
    moveBusinessTypeField(context, ID.parse(id), z.enum(['up', 'down']).parse(direction)),
  );
  if (result.ok) done();
  return result;
}

export async function copyFieldsAction(id: string) {
  const { context } = await requirePlatformAdmin();
  return toActionResult(() => copyFieldsToCompanies(context, ID.parse(id)));
}
