import { z } from 'zod';

import { LocaleSchema } from './auth';
import { BookingSchema } from './bookings';

/**
 * How long a patient has to tap Confirm on an agent proposal (Standards §10). After that the
 * proposal is stale — the slot may be gone and the patient has moved on — so it must be asked for
 * again instead of being confirmed by an old card.
 */
export const PENDING_ACTION_TTL_MINUTES = 10;

export const PendingActionKindSchema = z.enum(['BOOK', 'CANCEL', 'RESCHEDULE']);
export type PendingActionKind = z.infer<typeof PendingActionKindSchema>;

export const PendingActionStatusSchema = z.enum([
  'PENDING',
  'CONFIRMED',
  'DISMISSED',
  'EXPIRED',
  'FAILED',
]);
export type PendingActionStatus = z.infer<typeof PendingActionStatusSchema>;

/** Path params of `POST /agent/actions/:id/{confirm,dismiss}`: a cuid. */
export const AgentActionParamsSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{1,64}$/, { error: 'actionInvalid' }),
});
export type AgentActionParams = z.infer<typeof AgentActionParamsSchema>;

/**
 * A change the agent proposed, as the patient's confirm card shows it. Times are written in the
 * clinic's offset (`…T16:00:00+02:00`).
 *
 * - `BOOK`: `startsAt`/`endsAt` is the slot to book; `booking` is `null`.
 * - `CANCEL`: `startsAt`/`endsAt` is the visit being cancelled; `booking` is that visit.
 * - `RESCHEDULE`: `startsAt`/`endsAt` is the new slot; `booking` is the visit being moved.
 */
export const AgentActionSchema = z.object({
  id: z.string().min(1),
  kind: PendingActionKindSchema,
  status: PendingActionStatusSchema,
  /** After this instant (UTC ISO-8601) the card can no longer be confirmed. */
  expiresAt: z.string(),
  doctor: BookingSchema.shape.doctor,
  startsAt: z.string(),
  endsAt: z.string(),
  timeZone: z.string(),
  booking: z.object({ id: z.string().min(1), code: z.string(), startsAt: z.string() }).nullable(),
});
export type AgentAction = z.infer<typeof AgentActionSchema>;

/** Answer of `POST /agent/actions/:id/dismiss`. */
export const AgentActionResponseSchema = z.object({ action: AgentActionSchema });
export type AgentActionResponse = z.infer<typeof AgentActionResponseSchema>;

/**
 * Answer of `POST /agent/actions/:id/confirm`: the action (now CONFIRMED) and the booking it
 * produced — the new booking for BOOK/RESCHEDULE, the cancelled one for CANCEL.
 */
export const ConfirmAgentActionResponseSchema = z.object({
  action: AgentActionSchema,
  booking: BookingSchema,
});
export type ConfirmAgentActionResponse = z.infer<typeof ConfirmAgentActionResponseSchema>;

// ---- Agent chat (MAW-20) -------------------------------------------------------------------

/** Longest patient message the agent accepts (Standards §10: max 1 000 input chars). */
export const AGENT_MESSAGE_MAX_LENGTH = 1000;
/** Agent messages per user per minute (Standards §10). Each one costs model tokens. */
export const AGENT_RATE_LIMIT_PER_MINUTE = 20;
/** Tool calls the model may make while answering one message; then it gets a polite fallback. */
export const AGENT_MAX_TOOL_CALLS = 6;

/** A cuid as written by Prisma (`cuid(2)`): lower-case letters and digits. */
const IdSchema = z.string().regex(/^[a-z0-9]{1,64}$/, { error: 'conversationInvalid' });

/** Body of `POST /agent/messages`. Without `conversationId` a new conversation starts. */
export const AgentMessageRequestSchema = z.object({
  conversationId: IdSchema.optional(),
  text: z
    .string()
    .trim()
    .min(1, { error: 'messageEmpty' })
    .max(AGENT_MESSAGE_MAX_LENGTH, { error: 'messageTooLong' }),
});
export type AgentMessageRequest = z.infer<typeof AgentMessageRequestSchema>;

/** A quick reply the agent offered: tapping it sends `label` back as the next message. */
export const AgentOptionSchema = z.object({
  doctorId: z.string().min(1),
  startsAt: z.string(),
  label: z.string(),
});
export type AgentOption = z.infer<typeof AgentOptionSchema>;

/**
 * The confirm card event. `doctor`, `startsAt` and `fee` are what the issue asks for; the rest
 * (`endsAt`, `timeZone`, `booking`) lets the app render CANCEL/RESCHEDULE cards without a lookup.
 */
export const AgentActionCardSchema = z.object({
  actionId: z.string().min(1),
  kind: PendingActionKindSchema,
  doctor: AgentActionSchema.shape.doctor,
  startsAt: z.string(),
  endsAt: z.string(),
  timeZone: z.string(),
  fee: z.number().int(),
  expiresAt: z.string(),
  booking: AgentActionSchema.shape.booking,
});
export type AgentActionCard = z.infer<typeof AgentActionCardSchema>;

/** Codes of the stream's `error` event (the HTTP errors before the stream use `ErrorCode`). */
export const AgentStreamErrorCodeSchema = z.enum(['AI_UNAVAILABLE', 'AI_TIMEOUT']);
export type AgentStreamErrorCode = z.infer<typeof AgentStreamErrorCodeSchema>;

/**
 * Every Server-Sent Event of `POST /agent/messages`, in order: `meta`, then any mix of `tool` and
 * `token`, then optionally `options` and/or `action`, then exactly one `done` or `error`.
 */
export const AgentStreamEventSchema = z.discriminatedUnion('event', [
  z.object({
    event: z.literal('meta'),
    data: z.object({
      conversationId: z.string(),
      messageId: z.string(),
      locale: LocaleSchema,
    }),
  }),
  z.object({
    event: z.literal('tool'),
    data: z.object({ name: z.string(), args: z.unknown(), ok: z.boolean(), summary: z.string() }),
  }),
  z.object({ event: z.literal('token'), data: z.string() }),
  z.object({ event: z.literal('options'), data: z.array(AgentOptionSchema) }),
  z.object({ event: z.literal('action'), data: AgentActionCardSchema }),
  z.object({ event: z.literal('done'), data: z.object({ messageId: z.string() }) }),
  z.object({
    event: z.literal('error'),
    data: z.object({ code: AgentStreamErrorCodeSchema, message: z.string() }),
  }),
]);
export type AgentStreamEvent = z.infer<typeof AgentStreamEventSchema>;

/** One stored chat message, as `GET /agent/conversations/me` returns it for resume. */
export const AgentChatMessageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  locale: LocaleSchema,
  createdAt: z.string(),
  /** Quick replies offered with this (assistant) message; empty otherwise. */
  options: z.array(AgentOptionSchema),
  /** The proposal made with this (assistant) message, with its current status. */
  action: AgentActionSchema.nullable(),
});
export type AgentChatMessage = z.infer<typeof AgentChatMessageSchema>;

/** Answer of `GET /agent/conversations/me`: the latest conversation, or `null` if none yet. */
export const AgentConversationResponseSchema = z.object({
  conversation: z.object({ id: z.string(), messages: z.array(AgentChatMessageSchema) }).nullable(),
});
export type AgentConversationResponse = z.infer<typeof AgentConversationResponseSchema>;
