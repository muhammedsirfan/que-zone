import { z } from 'zod';
import { STRINGS } from '@/shared/strings/en';

export const CreateStaffSchema = z.object({
  email: z.email(STRINGS.validation.email).max(254),
  displayName: z.string().trim().min(1, STRINGS.validation.required).max(120),
  roleKey: z.string().min(1, STRINGS.validation.required).max(40),
});

export const SetRoleSchema = z.object({ membershipId: z.uuid(), roleKey: z.string().min(1).max(40) });
export const MembershipIdSchema = z.object({ membershipId: z.uuid() });
