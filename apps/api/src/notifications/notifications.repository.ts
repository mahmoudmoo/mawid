import { Injectable } from '@nestjs/common';

import { type NotificationPayload, type NotificationType } from '@mawid/shared';

import { PrismaService } from '../database/prisma.service';

/** The two types the clinic side creates; other stored types are not shown in the app. */
const SHOWN_TYPES: NotificationType[] = ['BOOKING_NEEDS_RESCHEDULE', 'BOOKING_CANCELLED_BY_CLINIC'];

const SELECT = { id: true, type: true, payload: true, readAt: true, createdAt: true } as const;

export interface NotificationRecord {
  id: string;
  type: NotificationType;
  payload: NotificationPayload;
  readAt: Date | null;
  createdAt: Date;
}

/** Position after the last row of a page (newest first). */
export interface NotificationCursor {
  createdAt: Date;
  id: string;
}

/**
 * Database access for notifications (module pattern: the only Prisma layer). Every query carries
 * `userId`, so a patient can only ever reach their own rows.
 */
@Injectable()
export class NotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  /** Newest first, starting after `after`; asks for one row more than `take` to detect a next page. */
  async list(
    userId: string,
    take: number,
    after: NotificationCursor | undefined,
  ): Promise<NotificationRecord[]> {
    const rows = await this.prisma.notification.findMany({
      where: {
        userId,
        type: { in: SHOWN_TYPES },
        ...(after === undefined
          ? {}
          : {
              OR: [
                { createdAt: { lt: after.createdAt } },
                { createdAt: after.createdAt, id: { lt: after.id } },
              ],
            }),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      select: SELECT,
    });
    return rows as NotificationRecord[];
  }

  countUnread(userId: string): Promise<number> {
    return this.prisma.notification.count({
      where: { userId, type: { in: SHOWN_TYPES }, readAt: null },
    });
  }

  /** The user's own notification, or `null` (also for someone else's). */
  async findOwn(userId: string, id: string): Promise<NotificationRecord | null> {
    const row = await this.prisma.notification.findFirst({
      where: { id, userId, type: { in: SHOWN_TYPES } },
      select: SELECT,
    });
    return row as NotificationRecord | null;
  }

  /** Marks one unread notification read; already-read ones keep their first read time. */
  async markRead(userId: string, id: string, now: Date): Promise<void> {
    await this.prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: now },
    });
  }

  /** @returns how many notifications changed. */
  async markAllRead(userId: string, now: Date): Promise<number> {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, type: { in: SHOWN_TYPES }, readAt: null },
      data: { readAt: now },
    });
    return count;
  }
}
