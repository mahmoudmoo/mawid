import {
  type Notification,
  type Prisma,
  type PrismaClient,
} from '../../src/generated/prisma/client';

export function createNotification(
  prisma: PrismaClient,
  userId: string,
  overrides: Partial<Prisma.NotificationUncheckedCreateInput> = {},
): Promise<Notification> {
  return prisma.notification.create({
    data: { userId, type: 'BOOKING_CONFIRMED', payload: { bookingCode: 'MW-2001' }, ...overrides },
  });
}
