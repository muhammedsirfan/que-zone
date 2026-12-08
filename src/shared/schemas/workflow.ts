import { z } from 'zod';
import { HOLD_REASONS } from '@/shared/domain/enums';
import { optionalText } from './common';

const stageKey = z.string().min(1).max(60);
const version = z.number().int().positive();

export const TransitionSchema = z.object({
  ticketId: z.uuid(),
  toStageKey: stageKey,
  /** The stage the caller saw; the move is refused if the ticket has moved since. */
  expectedFromStageKey: stageKey,
  expectedVersion: version.optional(),
  reason: optionalText(500),
  idempotencyKey: z.string().min(8).max(100).optional(),
});

export const SetHoldSchema = z.object({
  ticketId: z.uuid(),
  reason: z.enum(HOLD_REASONS),
  note: optionalText(500),
  expectedVersion: version,
});

export const ReleaseHoldSchema = z.object({ ticketId: z.uuid(), expectedVersion: version });

export const CompleteTicketSchema = z.object({ ticketId: z.uuid() });

export const AssignTechnicianSchema = z.object({
  ticketId: z.uuid(),
  technicianId: z.uuid().nullable(),
  expectedVersion: version,
});

export type TransitionInput = z.input<typeof TransitionSchema>;
