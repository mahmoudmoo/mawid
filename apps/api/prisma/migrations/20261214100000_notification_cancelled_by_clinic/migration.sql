-- In-app notifications for clinic-side booking changes (MAW-23). Additive: a new enum value only.
ALTER TYPE "NotificationType" ADD VALUE IF NOT EXISTS 'BOOKING_CANCELLED_BY_CLINIC';
