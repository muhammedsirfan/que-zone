'use client';

import { createContext, useContext, useMemo } from 'react';
import { DEFAULT_VOCABULARY, fill, fillDeep, type Vocabulary } from '@/shared/domain/vocabulary';
import { STRINGS } from '@/shared/strings/en';

interface Words {
  strings: typeof STRINGS;
  fill: (text: string) => string;
}

const build = (vocabulary: Vocabulary): Words => ({
  strings: fillDeep(STRINGS, vocabulary) as typeof STRINGS,
  fill: (text) => fill(text, vocabulary),
});

const WordsContext = createContext<Words>(build(DEFAULT_VOCABULARY));

/** Gives client components the business's words. The staff layout wraps the whole app in it. */
export function VocabularyProvider({
  vocabulary,
  children,
}: {
  vocabulary: Vocabulary;
  children: React.ReactNode;
}) {
  const words = useMemo(() => build(vocabulary), [vocabulary]);
  return <WordsContext.Provider value={words}>{children}</WordsContext.Provider>;
}

/** STRINGS with the business's words filled in. */
export const useStrings = () => useContext(WordsContext).strings;
/** For texts that arrive from the server with tokens in them (error messages, rule messages). */
export const useFill = () => useContext(WordsContext).fill;
