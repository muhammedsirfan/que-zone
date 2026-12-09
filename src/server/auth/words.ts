import { cache } from 'react';
import { getBusiness } from '@/server/services/tenancy';
import { fillDeep, type Vocabulary } from '@/shared/domain/vocabulary';
import { STRINGS } from '@/shared/strings/en';
import { requireSession } from './actor';

/** The signed-in business's words, read once per request. */
export const getVocabulary = cache(async (): Promise<Vocabulary> => {
  const { actor } = await requireSession();
  return (await getBusiness(actor)).settings.vocabulary;
});

/** STRINGS with the business's words filled in, for server components. */
export const getStrings = cache(async (): Promise<typeof STRINGS> => {
  return fillDeep(STRINGS, await getVocabulary()) as typeof STRINGS;
});
