import { z } from 'zod';

import { AgentActionSchema, CreateBookingSchema, RescheduleBookingSchema } from '@mawid/shared';

/** What the confirm card shows, stored with the action so it renders without re-reading data. */
export const ActionCardSchema = AgentActionSchema.pick({
  doctor: true,
  startsAt: true,
  endsAt: true,
  timeZone: true,
  booking: true,
});
export type ActionCard = z.infer<typeof ActionCardSchema>;

/**
 * The stored `PendingAgentAction.payload`, per kind: `input` is exactly what confirm will send to
 * the booking service, `card` is what the patient was shown. Re-validated on every read: the
 * JSON column is not typed by the database, and confirm must never act on a malformed input.
 */
export const PendingPayloadSchemas = {
  BOOK: z.object({ input: CreateBookingSchema, card: ActionCardSchema }),
  CANCEL: z.object({ input: z.object({ bookingId: z.string().min(1) }), card: ActionCardSchema }),
  RESCHEDULE: z.object({
    input: RescheduleBookingSchema.extend({ bookingId: z.string().min(1) }),
    card: ActionCardSchema,
  }),
} as const;

export type BookPayload = z.infer<typeof PendingPayloadSchemas.BOOK>;
export type CancelPayload = z.infer<typeof PendingPayloadSchemas.CANCEL>;
export type ReschedulePayload = z.infer<typeof PendingPayloadSchemas.RESCHEDULE>;

/** A pending action's kind together with its matching payload. */
export type PendingProposal =
  | { kind: 'BOOK'; payload: BookPayload }
  | { kind: 'CANCEL'; payload: CancelPayload }
  | { kind: 'RESCHEDULE'; payload: ReschedulePayload };
