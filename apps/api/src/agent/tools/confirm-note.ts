import type { AgentAction, Locale } from '@mawid/shared';

import { timeLabel, type TimeLabel } from '../../common/time/time-label';

/**
 * Returned with every proposal so the model tells the patient the truth: nothing has changed yet.
 * Without it a model tends to announce "Booked!" after a propose call.
 */
export const CONFIRM_NOTE =
  'Nothing has changed yet. The patient must tap Confirm on the card within 10 minutes.';

/** What every `propose_*` tool hands the model. */
export interface ProposalData {
  action: AgentAction;
  /** The proposed visit time (the new one for a reschedule), in words (MAW-36). */
  when: TimeLabel;
  /** The booking's current time, for cancel and reschedule. */
  bookingWhen?: TimeLabel;
  note: string;
}

/**
 * The model's view of a stored proposal: the action plus ready-made time words in the card's
 * zone and the patient's language, so it never works out a weekday from an ISO string.
 */
export function proposalData(action: AgentAction, locale: Locale): ProposalData {
  return {
    action,
    when: timeLabel(action.startsAt, locale, action.timeZone),
    ...(action.booking === null
      ? {}
      : { bookingWhen: timeLabel(action.booking.startsAt, locale, action.timeZone) }),
    note: CONFIRM_NOTE,
  };
}
