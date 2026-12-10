'use client';

import { useState } from 'react';
import { NativeSelect } from '@/components/app/form';
import { Input } from '@/components/ui/input';
import { joinPhone, splitPhone, type PhoneCountry } from '@/shared/domain/phone';
import { useStrings } from '@/components/app/vocabulary';
import { fmt } from '@/shared/strings/en';

/**
 * A country code list next to the number. Starts on the business country; the server still
 * checks the joined number. `name` adds a hidden field for plain forms; `onValueChange` is for
 * react-hook-form.
 */
export function PhoneInput({
  id,
  name,
  countries,
  defaultCountry,
  defaultValue = '',
  onValueChange,
  inputProps,
}: {
  id: string;
  name?: string;
  countries: PhoneCountry[];
  defaultCountry: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  inputProps?: Omit<React.ComponentProps<'input'>, 'id' | 'name' | 'value' | 'onChange' | 'defaultValue'>;
}) {
  const STRINGS = useStrings();
  const start = splitPhone(defaultValue, defaultCountry);
  const [country, setCountry] = useState(start.country);
  const [number, setNumber] = useState(start.number);
  const value = joinPhone(country, number);

  function change(nextCountry: string, nextNumber: string) {
    setCountry(nextCountry);
    setNumber(nextNumber);
    onValueChange?.(joinPhone(nextCountry, nextNumber));
  }

  return (
    <div className="flex min-w-0 flex-1 gap-2">
      <NativeSelect
        aria-label={STRINGS.customers.countryCode}
        value={country}
        onChange={(event) => change(event.target.value, number)}
        className="w-32 shrink-0"
        disabled={inputProps?.disabled}
      >
        {countries.map((c) => (
          <option key={c.code} value={c.code}>
            {fmt(STRINGS.customers.countryOption, { dial: c.dial, name: c.name })}
          </option>
        ))}
      </NativeSelect>
      <Input
        {...inputProps}
        id={id}
        type="tel"
        inputMode="tel"
        value={number}
        onChange={(event) => change(country, event.target.value)}
        className="h-11 min-w-0 flex-1"
      />
      {name ? <input type="hidden" name={name} value={value} /> : null}
    </div>
  );
}
