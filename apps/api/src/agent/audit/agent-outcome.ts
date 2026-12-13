import type { AgentOutcome, PendingActionKind } from '@mawid/shared';

/**
 * The outcome of a conversation, from what the patient confirmed and what the agent found.
 *
 * Precedence (highest first): a confirmed reschedule, a confirmed cancel, a confirmed booking,
 * then `no_slot` (the agent searched and found nothing), else `answered`. Why precedence and not
 * "the last action": the dashboard filters by outcome in SQL, and a fixed order is what that query
 * can express; the repository's `outcomeWhere` mirrors this function and the integration tests pin
 * both to the same table.
 */
export function deriveOutcome(facts: {
  confirmedKinds: readonly PendingActionKind[];
  foundNoSlot: boolean;
}): AgentOutcome {
  const { confirmedKinds } = facts;
  if (confirmedKinds.includes('RESCHEDULE')) return 'rescheduled';
  if (confirmedKinds.includes('CANCEL')) return 'cancelled';
  if (confirmedKinds.includes('BOOK')) return 'booked';
  return facts.foundNoSlot ? 'no_slot' : 'answered';
}
