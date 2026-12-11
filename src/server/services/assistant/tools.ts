import { getView, requestCallback, sendMessage } from '@/server/services/tracking';
import { AssistantCallbackSchema } from '@/shared/schemas/assistant';
import { buildFacts } from './context';
import type { FunctionDeclaration } from './gemini';

/**
 * The assistant's only tools. None takes a ticket number: the server binds both to the customer's tracking
 * token, so the model can reach no other ticket and nothing that is not on the customer's own page.
 */
export const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'get_ticket_status',
    description:
      "Reads the customer's job again: current step, expected date, estimate and messages from the shop. Use it when the customer asks whether anything changed.",
  },
  {
    name: 'request_callback',
    description:
      'Asks the shop staff to call the customer back. Use it when the customer wants to talk to a person or asks something the facts do not answer.',
    parameters: {
      type: 'OBJECT',
      properties: {
        preferred_time: {
          type: 'STRING',
          description: 'When the customer would like the call, in their words.',
        },
        note: { type: 'STRING', description: 'What the customer wants to talk about, in one sentence.' },
      },
    },
  },
  {
    name: 'leave_message',
    description:
      'Passes a written message from the customer to the shop staff (M38). Use it when the customer wants to tell the staff something or ask them a question that can wait for a written reply. Read the message back to the customer first.',
    parameters: {
      type: 'OBJECT',
      properties: {
        message: { type: 'STRING', description: "The customer's message, in their own words." },
      },
    },
  },
];

/** Runs one tool for the token's ticket. Answers are plain data for the model; errors are answers too. */
export async function runTool(token: string, name: string, args: unknown): Promise<Record<string, unknown>> {
  switch (name) {
    case 'get_ticket_status': {
      const view = await getView(token);
      const facts = view && buildFacts(view);
      return facts ? { facts } : { error: 'The status is not available.' };
    }
    case 'request_callback': {
      const parsed = AssistantCallbackSchema.safeParse(args ?? {});
      if (!parsed.success) return { error: 'The callback details were not valid.' };
      try {
        await requestCallback(token, {
          preferredTime: parsed.data.preferred_time,
          note: parsed.data.note ? `Assistant: ${parsed.data.note}` : 'Asked through the assistant.',
        });
        return { booked: true };
      } catch {
        return { error: 'The callback could not be booked right now.' };
      }
    }
    case 'leave_message': {
      const text = (args as { message?: unknown } | null)?.message;
      if (typeof text !== 'string' || !text.trim()) return { error: 'The message was empty.' };
      try {
        await sendMessage(token, { message: `Through the assistant: ${text.trim()}`.slice(0, 1000) });
        return { sent: true };
      } catch {
        return { error: 'The message could not be sent right now.' };
      }
    }
    default:
      return { error: `There is no tool called ${name}.` };
  }
}
