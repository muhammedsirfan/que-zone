'use server';

import { revalidatePath } from 'next/cache';
import { getActorContext } from '@/server/auth/actor';
import { toActionResult } from '@/server/lib/action-result';
import { transition } from '@/server/services/workflow';

/**
 * A card was dropped on a step. The engine decides: when it allows the move, the ticket moves. When a
 * record or a rule is still missing (or this role may not make the move), nothing changes and the screen
 * opens the ticket, where the next-step box asks for what is needed (Q86).
 */
export async function boardMoveAction(input: { ticketId: string; from: string; to: string }) {
  const actor = await getActorContext();
  const result = await toActionResult(() =>
    transition(actor, {
      ticketId: input.ticketId,
      expectedFromStageKey: input.from,
      toStageKey: input.to,
    }),
  );
  revalidatePath('/tickets');
  return result.ok ? { moved: true as const } : { moved: false as const };
}
