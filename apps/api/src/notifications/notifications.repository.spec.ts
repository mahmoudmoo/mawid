import { NotificationsRepository } from './notifications.repository';

import type { PrismaService } from '../database/prisma.service';

const NOW = new Date('2026-12-14T10:00:00Z');
const SHOWN = { in: ['BOOKING_NEEDS_RESCHEDULE', 'BOOKING_CANCELLED_BY_CLINIC'] };

function setup() {
  const notification = {
    findMany: jest.fn().mockResolvedValue([]),
    findFirst: jest.fn().mockResolvedValue({ id: 'n1' }),
    count: jest.fn().mockResolvedValue(2),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  };
  return {
    notification,
    repo: new NotificationsRepository({ notification } as unknown as PrismaService),
  };
}

describe('NotificationsRepository (unit)', () => {
  it("lists only the user's rows, newest first, one extra row for the next-page check", async () => {
    const { notification, repo } = setup();
    await repo.list('p1', 20, undefined);
    expect(notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'p1', type: SHOWN },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: 21,
      }),
    );
  });

  it('continues strictly after the cursor row', async () => {
    const { notification, repo } = setup();
    await repo.list('p1', 20, { createdAt: NOW, id: 'n5' });
    expect(notification.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          userId: 'p1',
          type: SHOWN,
          OR: [{ createdAt: { lt: NOW } }, { createdAt: NOW, id: { lt: 'n5' } }],
        },
      }),
    );
  });

  it('counts only unread rows of the user', async () => {
    const { notification, repo } = setup();
    await expect(repo.countUnread('p1')).resolves.toBe(2);
    expect(notification.count).toHaveBeenCalledWith({
      where: { userId: 'p1', type: SHOWN, readAt: null },
    });
  });

  it('finds a notification only inside the user scope', async () => {
    const { notification, repo } = setup();
    await repo.findOwn('p1', 'n1');
    expect(notification.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'n1', userId: 'p1', type: SHOWN } }),
    );
  });

  it('marks read only an unread row of the user', async () => {
    const { notification, repo } = setup();
    await repo.markRead('p1', 'n1', NOW);
    expect(notification.updateMany).toHaveBeenCalledWith({
      where: { id: 'n1', userId: 'p1', readAt: null },
      data: { readAt: NOW },
    });
  });

  it('marks all unread rows of the user read and returns how many', async () => {
    const { notification, repo } = setup();
    await expect(repo.markAllRead('p1', NOW)).resolves.toBe(1);
    expect(notification.updateMany).toHaveBeenCalledWith({
      where: { userId: 'p1', type: SHOWN, readAt: null },
      data: { readAt: NOW },
    });
  });
});
