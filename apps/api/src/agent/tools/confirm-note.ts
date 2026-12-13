/**
 * Returned with every proposal so the model tells the patient the truth: nothing has changed yet.
 * Without it a model tends to announce "Booked!" after a propose call.
 */
export const CONFIRM_NOTE =
  'Nothing has changed yet. The patient must tap Confirm on the card within 10 minutes.';
