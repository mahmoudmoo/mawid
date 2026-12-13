import { z } from 'zod';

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
