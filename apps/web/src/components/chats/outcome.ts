import type { BadgeStatus } from '@/components/ui/badge';
import type { AgentOutcome } from '@mawid/shared';

/** Badge colour of each outcome (design `d-chats`). The label always carries the meaning too. */
export const OUTCOME_STATUS: Record<AgentOutcome, BadgeStatus> = {
  booked: 'success',
  cancelled: 'danger',
  rescheduled: 'success',
  answered: 'info',
  no_slot: 'warning',
};
