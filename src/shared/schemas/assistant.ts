import { z } from 'zod';
import { PREFERRED_LANGUAGES } from '@/shared/domain/enums';

/** How much of the conversation the browser sends each time (spec 2026-12-10 customer assistant §5). */
export const CHAT_MAX_MESSAGES = 12;
export const CHAT_MAX_LENGTH = 1000;

export const ChatMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string().trim().min(1).max(CHAT_MAX_LENGTH),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

/** One chat turn: the language and the latest messages, the customer's last. */
export const ChatSchema = z
  .object({
    language: z.enum(PREFERRED_LANGUAGES),
    messages: z.array(ChatMessageSchema).min(1).max(CHAT_MAX_MESSAGES),
  })
  .refine((value) => value.messages.at(-1)?.role === 'user', { path: ['messages'] });

/** What the assistant may pass when it books a callback. */
export const AssistantCallbackSchema = z.object({
  preferred_time: z.string().trim().max(200).optional(),
  note: z.string().trim().max(1000).optional(),
});

/** The customer starts a web call in one of the company's languages (M32). */
export const StartWebCallSchema = z.object({ language: z.enum(PREFERRED_LANGUAGES) });

/** Token counts Google reported to the browser; numbers only, kept for cost study. */
export const WebCallUsageSchema = z
  .record(z.string().max(60), z.number().int().min(0).max(100_000_000))
  .refine((value) => Object.keys(value).length <= 20)
  .nullable()
  .catch(null);
