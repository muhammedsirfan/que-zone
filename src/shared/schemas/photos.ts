import { z } from 'zod';
import { PHOTO_KINDS } from '@/shared/domain/enums';

export const RequestUploadSchema = z.object({
  ticketId: z.uuid(),
  kind: z.enum(PHOTO_KINDS).default('intake'),
  contentType: z.string().max(100),
  sizeBytes: z.number().int().positive(),
});

export const ConfirmUploadSchema = z.object({
  ticketId: z.uuid(),
  kind: z.enum(PHOTO_KINDS).default('intake'),
  path: z.string().max(200),
  width: z.number().int().positive().max(20000).optional(),
  height: z.number().int().positive().max(20000).optional(),
});

export const RemovePhotoSchema = z.object({ ticketId: z.uuid(), photoId: z.uuid() });
