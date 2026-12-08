import { z } from 'zod';
import { STRINGS } from '@/shared/strings/en';

export const LoginSchema = z.object({ email: z.email().max(254), password: z.string().min(1).max(200) });

export const ChangePasswordSchema = z
  .object({
    password: z.string().min(8, STRINGS.password.tooShort).max(200),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { message: STRINGS.password.mismatch, path: ['confirm'] });
