import { Injectable, NotFoundException } from '@nestjs/common';

import {
  ErrorCode,
  NOTIFICATIONS_PAGE_SIZE,
  type Notification,
  type NotificationList,
  type NotificationsQuery,
  type ReadAllResponse,
  type UnreadCount,
} from '@mawid/shared';

import { Clock } from '../common/time/clock';
import { notificationText } from './notification-content';
import {
  type NotificationCursor,
  type NotificationRecord,
  NotificationsRepository,
} from './notifications.repository';

import type { AuthPrincipal } from '../auth/principal';

/** Cursor = `createdAt` (ms) and id of the last row of a page. Opaque to clients. */
function encodeCursor(row: NotificationCursor): string {
  return Buffer.from(`${row.createdAt.getTime()}|${row.id}`).toString('base64url');
}

/** `null` for a malformed cursor: the list then starts from the top instead of failing. */
function decodeCursor(cursor: string): NotificationCursor | null {
  const [time, id] = Buffer.from(cursor, 'base64url').toString().split('|');
  const ms = Number(time);
  if (!id || !Number.isInteger(ms) || !/^[a-z0-9]{1,64}$/.test(id)) return null;
  const createdAt = new Date(ms);
  return Number.isNaN(createdAt.getTime()) ? null : { createdAt, id };
}

function toNotification(row: NotificationRecord): Notification {
  return {
    id: row.id,
    type: row.type,
    // Words are re-made from the stored facts, so old rows follow the current date format.
    payload: { ...row.payload, ...notificationText(row.type, row.payload) },
    readAt: row.readAt ? row.readAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * The patient's in-app notifications (MAW-23). They are written by the bookings and schedule
 * modules in the same transaction as the change they describe; this service only reads and marks
 * them read. Everything is scoped to the signed-in user, and another user's id answers 404 so ids
 * cannot be probed.
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly repo: NotificationsRepository,
    private readonly clock: Clock,
  ) {}

  async list(principal: AuthPrincipal, query: NotificationsQuery): Promise<NotificationList> {
    const after = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    const rows = await this.repo.list(
      principal.userId,
      NOTIFICATIONS_PAGE_SIZE,
      after ?? undefined,
    );
    const page = rows.slice(0, NOTIFICATIONS_PAGE_SIZE);
    const last = page.at(-1);
    return {
      notifications: page.map(toNotification),
      nextCursor:
        rows.length > NOTIFICATIONS_PAGE_SIZE && last
          ? encodeCursor({ createdAt: last.createdAt, id: last.id })
          : null,
    };
  }

  async unreadCount(principal: AuthPrincipal): Promise<UnreadCount> {
    return { count: await this.repo.countUnread(principal.userId) };
  }

  /**
   * Marks one notification read (idempotent: the first read time is kept).
   *
   * @throws NotFoundException not this user's notification.
   */
  async markRead(principal: AuthPrincipal, id: string): Promise<Notification> {
    await this.repo.markRead(principal.userId, id, this.clock.now());
    const updated = await this.repo.findOwn(principal.userId, id);
    if (!updated) {
      throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Notification not found' });
    }
    return toNotification(updated);
  }

  async markAllRead(principal: AuthPrincipal): Promise<ReadAllResponse> {
    return { updated: await this.repo.markAllRead(principal.userId, this.clock.now()) };
  }
}
