import type { AgentAction } from '@mawid/shared';

import { actionCard, optionsFromSlots } from './agent-options';

const slots = [
  {
    doctorId: 'd1',
    doctorNameEn: 'Dr. Sara Nabil',
    doctorNameAr: 'د. سارة نبيل',
    startsAt: '2026-12-13T16:00:00+02:00',
  },
  {
    doctorId: 'd2',
    doctorNameEn: 'Dr. Omar Adel',
    doctorNameAr: 'د. عمر عادل',
    startsAt: '2026-12-14T09:30:00+02:00',
  },
];

describe('optionsFromSlots', () => {
  it('labels slots in English with a 12-hour clinic time', () => {
    expect(optionsFromSlots(slots, 'en', 'Africa/Cairo')).toEqual([
      { doctorId: 'd1', startsAt: slots[0]?.startsAt, label: 'Dr. Sara Nabil · Sun 4:00 PM' },
      { doctorId: 'd2', startsAt: slots[1]?.startsAt, label: 'Dr. Omar Adel · Mon 9:30 AM' },
    ]);
  });

  it('labels slots in Arabic with Latin digits', () => {
    expect(optionsFromSlots(slots, 'ar', 'Africa/Cairo').map((option) => option.label)).toEqual([
      'د. سارة نبيل · الأحد 4:00 م',
      'د. عمر عادل · الاثنين 9:30 ص',
    ]);
  });

  it('is empty without slots', () => {
    expect(optionsFromSlots([], 'en', 'Africa/Cairo')).toEqual([]);
  });
});

describe('actionCard', () => {
  it('flattens a proposal into the confirm-card event with the fee', () => {
    const action: AgentAction = {
      id: 'act1',
      kind: 'CANCEL',
      status: 'PENDING',
      expiresAt: '2026-12-09T08:10:00.000Z',
      doctor: {
        id: 'd1',
        nameEn: 'Dr. Sara',
        nameAr: 'د. سارة',
        specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
        feeEgp: 400,
      },
      startsAt: '2026-12-13T16:00:00+02:00',
      endsAt: '2026-12-13T16:30:00+02:00',
      timeZone: 'Africa/Cairo',
      booking: { id: 'b1', code: 'MW-1', startsAt: '2026-12-13T16:00:00+02:00' },
    };
    expect(actionCard(action)).toEqual({
      actionId: 'act1',
      kind: 'CANCEL',
      doctor: action.doctor,
      startsAt: action.startsAt,
      endsAt: action.endsAt,
      timeZone: 'Africa/Cairo',
      fee: 400,
      expiresAt: action.expiresAt,
      booking: action.booking,
    });
  });
});
