import {
  cancelledByClinicNotification,
  needsRescheduleNotification,
  type ChangedBooking,
} from './notification-content';

const booking: ChangedBooking = {
  id: 'b1',
  code: 'MW-2041',
  patientId: 'u1',
  startsAt: new Date('2026-12-20T08:00:00Z'),
  doctor: { nameEn: 'Dr. Sara', nameAr: 'د. سارة' },
};

describe('notification content', () => {
  it('asks the patient to pick a new time, in both languages, in clinic time', () => {
    const draft = needsRescheduleNotification(booking, 'Africa/Cairo');
    expect(draft).toMatchObject({
      userId: 'u1',
      type: 'BOOKING_NEEDS_RESCHEDULE',
      payload: {
        bookingId: 'b1',
        bookingCode: 'MW-2041',
        startsAt: '2026-12-20T10:00:00+02:00',
        timeZone: 'Africa/Cairo',
        doctorNameEn: 'Dr. Sara',
        doctorNameAr: 'د. سارة',
      },
    });
    expect(draft.payload.body.en).toContain('Dr. Sara');
    expect(draft.payload.body.en).toContain('10:00');
    expect(draft.payload.body.ar).toContain('د. سارة');
    expect(draft.payload.title.ar).not.toBe(draft.payload.title.en);
  });

  it('tells the patient the clinic cancelled the visit', () => {
    const draft = cancelledByClinicNotification(booking, 'Africa/Cairo');
    expect(draft.type).toBe('BOOKING_CANCELLED_BY_CLINIC');
    expect(draft.payload.body.en).toContain('cancelled by the clinic');
    expect(draft.payload.body.ar).toContain('د. سارة');
  });
});
