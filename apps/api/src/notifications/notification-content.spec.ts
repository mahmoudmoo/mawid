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
    expect(draft.payload.body.en).toContain('Sun 20 Dec · 10:00 AM');
    expect(draft.payload.body.ar).toContain('د. سارة');
    expect(draft.payload.title.ar).not.toBe(draft.payload.title.en);
  });

  it('tells the patient the clinic cancelled the visit', () => {
    const draft = cancelledByClinicNotification(booking, 'Africa/Cairo');
    expect(draft.type).toBe('BOOKING_CANCELLED_BY_CLINIC');
    expect(draft.payload.body.en).toContain('cancelled by the clinic');
    expect(draft.payload.body.ar).toContain('د. سارة');
  });

  it('says 14 Dec for a 4:30 PM Cairo visit, in both languages (MAW-39)', () => {
    const visit = { ...booking, startsAt: new Date('2026-12-14T14:30:00Z') };
    const { payload } = cancelledByClinicNotification(visit, 'Africa/Cairo');
    expect(payload.startsAt).toBe('2026-12-14T16:30:00+02:00');
    expect(payload.body.en).toContain('on Mon 14 Dec · 4:30 PM was');
    expect(payload.body.ar).toContain('يوم الاثنين 14 ديسمبر · 4:30 م اتلغى');
    expect(payload.body.ar).not.toMatch(/[٠-٩]/);
  });

  it('uses the clinic date across the Cairo midnight boundary', () => {
    // 22:30 UTC is 00:30 the next day in Cairo; 21:30 UTC is still 23:30 the same day.
    const after = needsRescheduleNotification(
      { ...booking, startsAt: new Date('2026-12-14T22:30:00Z') },
      'Africa/Cairo',
    );
    expect(after.payload.body.en).toContain('Tue 15 Dec · 12:30 AM');
    expect(after.payload.body.ar).toContain('الثلاثاء 15 ديسمبر · 12:30 ص');
    const before = needsRescheduleNotification(
      { ...booking, startsAt: new Date('2026-12-14T21:30:00Z') },
      'Africa/Cairo',
    );
    expect(before.payload.body.en).toContain('Mon 14 Dec · 11:30 PM');
    expect(before.payload.body.ar).toContain('الاثنين 14 ديسمبر · 11:30 م');
  });
});
