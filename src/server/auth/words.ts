import { cache } from 'react';
import { getBusiness } from '@/server/services/tenancy';
import { toZonedInput } from '@/shared/domain/dates';
import { fillDeep, type Vocabulary } from '@/shared/domain/vocabulary';
import { STRINGS } from '@/shared/strings/en';
import { requireSession } from './actor';

/** The signed-in business, read once per request. */
const currentBusiness = cache(async () => {
  const { actor } = await requireSession();
  return getBusiness(actor);
});

/** The signed-in business's words, read once per request. */
export const getVocabulary = cache(async (): Promise<Vocabulary> => {
  return (await currentBusiness()).settings.vocabulary;
});

/** Today's date ("2026-12-10") in the business time zone, for the overdue marker. */
export const getBusinessToday = cache(async (): Promise<string> => {
  return toZonedInput(new Date(), (await currentBusiness()).timezone).slice(0, 10);
});

/** STRINGS with the business's words filled in, for server components. */
export const getStrings = cache(async (): Promise<typeof STRINGS> => {
  return fillDeep(STRINGS, await getVocabulary()) as typeof STRINGS;
});
