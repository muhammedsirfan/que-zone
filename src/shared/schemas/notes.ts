import { z } from 'zod';
import { STRINGS } from '@/shared/strings/en';

const body = z.string().trim().min(1, STRINGS.validation.required).max(5000);

export const AddNoteSchema = z.object({ ticketId: z.uuid(), body, isInternal: z.boolean().default(true) });
export const CorrectNoteSchema = z.object({ noteId: z.uuid(), body });
