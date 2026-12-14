import { describe, expect, it } from 'vitest';

import {
  NotificationListSchema,
  NotificationParamsSchema,
  NotificationsQuerySchema,
  NotificationTypeSchema,
  UnreadCountSchema,
} from './notifications';

const notification = {
  id: 'n1',
  type: 'BOOKING_NEEDS_RESCHEDULE',
  payload: {
    bookingId: 'b1',
    bookingCode: 'MW-2041',
    startsAt: '2026-12-20T10:00:00+02:00',
    timeZone: 'Africa/Cairo',
    doctorNameEn: 'Dr. Sara',
    doctorNameAr: 'د. سارة',
    title: { en: 'Please reschedule', ar: 'برجاء تغيير الموعد' },
    body: { en: 'Time off', ar: 'إجازة' },
  },
  readAt: null,
  createdAt: '2026-12-14T08:00:00.000Z',
};

describe('notification schemas', () => {
  it('accepts a list page and a last-page cursor', () => {
    const parsed = NotificationListSchema.parse({
      notifications: [notification],
      nextCursor: null,
    });
    expect(parsed.notifications).toHaveLength(1);
  });

  it('knows only the two clinic-side types', () => {
    expect(NotificationTypeSchema.safeParse('BOOKING_CANCELLED_BY_CLINIC').success).toBe(true);
    expect(NotificationTypeSchema.safeParse('BOOKING_CONFIRMED').success).toBe(false);
  });

  it('rejects a payload without both languages', () => {
    const broken = { ...notification, payload: { ...notification.payload, title: { en: 'x' } } };
    expect(
      NotificationListSchema.safeParse({ notifications: [broken], nextCursor: null }).success,
    ).toBe(false);
  });

  it('validates ids, cursor and counts', () => {
    expect(NotificationParamsSchema.safeParse({ id: 'abc123' }).success).toBe(true);
    expect(NotificationParamsSchema.safeParse({ id: '../x' }).success).toBe(false);
    expect(NotificationsQuerySchema.safeParse({ cursor: '' }).success).toBe(false);
    expect(UnreadCountSchema.safeParse({ count: -1 }).success).toBe(false);
  });
});
