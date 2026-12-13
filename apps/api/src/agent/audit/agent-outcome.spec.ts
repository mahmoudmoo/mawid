import { deriveOutcome } from './agent-outcome';

describe('deriveOutcome', () => {
  it.each([
    [['BOOK'], false, 'booked'],
    [['CANCEL'], false, 'cancelled'],
    [['RESCHEDULE'], false, 'rescheduled'],
    [['BOOK', 'CANCEL'], false, 'cancelled'],
    [['BOOK', 'RESCHEDULE'], true, 'rescheduled'],
    [['BOOK'], true, 'booked'],
    [[], true, 'no_slot'],
    [[], false, 'answered'],
  ] as const)('confirmed %j, no slot %s → %s', (confirmedKinds, foundNoSlot, expected) => {
    expect(deriveOutcome({ confirmedKinds, foundNoSlot })).toBe(expected);
  });
});
