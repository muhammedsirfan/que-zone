'use client';

import { Button } from '@/components/ui/button';
import type { PreferredLanguage } from '@/shared/domain/enums';

/** Big buttons, one per language the company offers, each named in its own script. */
export function LanguagePicker({
  languages,
  names,
  title,
  onChoose,
}: {
  languages: PreferredLanguage[];
  names: Record<PreferredLanguage, string>;
  title: string;
  onChoose: (language: PreferredLanguage) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-3 text-lg font-semibold">{title}</legend>
      {languages.map((language) => (
        <Button
          key={language}
          type="button"
          variant="outline"
          lang={language}
          className="min-h-14 justify-start text-lg"
          onClick={() => onChoose(language)}
        >
          {names[language]}
        </Button>
      ))}
    </fieldset>
  );
}
