import { z } from 'zod';

/** Notifications are listed 20 at a time, newest first. */
export const NOTIFICATIONS_PAGE_SIZE = 20;

/**
 * What the clinic can do to a visit without the patient asking: the doctor blocked the time
 * (`BOOKING_NEEDS_RESCHEDULE`) or the clinic cancelled it (`BOOKING_CANCELLED_BY_CLINIC`).
 */
export const NotificationTypeSchema = z.enum([
  'BOOKING_NEEDS_RESCHEDULE',
  'BOOKING_CANCELLED_BY_CLINIC',
]);
export type NotificationType = z.infer<typeof NotificationTypeSchema>;

const BilingualSchema = z.object({ en: z.string(), ar: z.string() });

/**
 * The stored payload. Text is written in both languages when the notification is created, so the
 * app shows it in the patient's current language without a second request and a later language
 * change re-renders old notifications correctly.
 */
export const NotificationPayloadSchema = z.object({
  bookingId: z.string().min(1),
  bookingCode: z.string().min(1),
  /** Clinic-local ISO time of the visit, with the UTC offset. */
  startsAt: z.string(),
  timeZone: z.string(),
  doctorNameEn: z.string(),
  doctorNameAr: z.string(),
  title: BilingualSchema,
  body: BilingualSchema,
});
export type NotificationPayload = z.infer<typeof NotificationPayloadSchema>;

export const NotificationSchema = z.object({
  id: z.string().min(1),
  type: NotificationTypeSchema,
  payload: NotificationPayloadSchema,
  readAt: z.string().nullable(),
  createdAt: z.string(),
});
export type Notification = z.infer<typeof NotificationSchema>;

/** Query of `GET /notifications/me`. `cursor` is opaque: pass back `nextCursor`. */
export const NotificationsQuerySchema = z.object({
  cursor: z.string().min(1).max(200).optional(),
});
export type NotificationsQuery = z.infer<typeof NotificationsQuerySchema>;

/** Path params of `POST /notifications/:id/read`. */
export const NotificationParamsSchema = z.object({
  id: z.string().regex(/^[a-z0-9]{1,64}$/, { error: 'notificationInvalid' }),
});
export type NotificationParams = z.infer<typeof NotificationParamsSchema>;

export const NotificationListSchema = z.object({
  notifications: z.array(NotificationSchema),
  /** Pass as `cursor` for the next page; `null` on the last page. */
  nextCursor: z.string().nullable(),
});
export type NotificationList = z.infer<typeof NotificationListSchema>;

export const UnreadCountSchema = z.object({ count: z.number().int().min(0) });
export type UnreadCount = z.infer<typeof UnreadCountSchema>;

export const ReadAllResponseSchema = z.object({ updated: z.number().int().min(0) });
export type ReadAllResponse = z.infer<typeof ReadAllResponseSchema>;
