import { z } from 'zod';

/** Forms send '' for untouched fields; treat that as "not given". */
export const emptyAsUndefined = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    schema.optional(),
  );

export const optionalText = (max: number) => emptyAsUndefined(z.string().trim().max(max));
