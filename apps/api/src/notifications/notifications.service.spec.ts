import { NotFoundException } from '@nestjs/common';

import { NOTIFICATIONS_PAGE_SIZE } from '@mawid/shared';

import { Clock } from '../common/time/clock';
import { NotificationsService } from './notifications.service';

import type { NotificationsRepository } from './notifications.repository';

const NOW = new Date('2026-12-14T10:00:00Z');
const patient = { userId: 'p1', role: 'PATIENT' as const, clinicId: null };

function row(id: string, createdAt: Date, readAt: Date | null = null) {
  return {
    id,
    type: 'BOOKING_NEEDS_RESCHEDULE' as const,
    payload: {} as never,
    readAt,
    createdAt,
  };
}

function setup() {
  const repo = {
    list: jest.fn().mockResolvedValue([]),
    countUnread: jest.fn().mockResolvedValue(4),
    findOwn: jest.fn().mockResolvedValue(row('n1', NOW)),
    markRead: jest.fn().mockResolvedValue(undefined),
    markAllRead: jest.fn().mockResolvedValue(3),
  };
  const clock = new Clock();
  jest.spyOn(clock, 'now').mockReturnValue(NOW);
  return {
    repo,
    service: new NotificationsService(repo as unknown as NotificationsRepository, clock),
  };
}

describe('NotificationsService', () => {
  it('lists the first page of the signed-in patient with no next cursor', async () => {
    const { repo, service } = setup();
    repo.list.mockResolvedValue([row('n1', NOW, NOW)]);
    const result = await service.list(patient, {});
    expect(repo.list).toHaveBeenCalledWith('p1', NOTIFICATIONS_PAGE_SIZE, undefined);
    expect(result.nextCursor).toBeNull();
    expect(result.notifications[0]).toMatchObject({
      id: 'n1',
      readAt: NOW.toISOString(),
      createdAt: NOW.toISOString(),
    });
  });

  it('returns a cursor when there is one more row than a page, and resumes from it', async () => {
    const { repo, service } = setup();
    const rows = Array.from({ length: NOTIFICATIONS_PAGE_SIZE + 1 }, (_, i) =>
      row(`n${i}`, new Date(NOW.getTime() - i * 1000)),
    );
    repo.list.mockResolvedValue(rows);
    const first = await service.list(patient, {});
    expect(first.notifications).toHaveLength(NOTIFICATIONS_PAGE_SIZE);
    expect(first.nextCursor).not.toBeNull();

    await service.list(patient, { cursor: first.nextCursor ?? '' });
    const last = rows[NOTIFICATIONS_PAGE_SIZE - 1];
    expect(repo.list).toHaveBeenLastCalledWith('p1', NOTIFICATIONS_PAGE_SIZE, {
      createdAt: last?.createdAt,
      id: last?.id,
    });
  });

  it('starts from the top for a malformed cursor', async () => {
    const { repo, service } = setup();
    await service.list(patient, { cursor: 'not-a-cursor' });
    expect(repo.list).toHaveBeenCalledWith('p1', NOTIFICATIONS_PAGE_SIZE, undefined);
  });

  it('counts unread for the signed-in patient', async () => {
    const { repo, service } = setup();
    await expect(service.unreadCount(patient)).resolves.toEqual({ count: 4 });
    expect(repo.countUnread).toHaveBeenCalledWith('p1');
  });

  it('marks one read and returns it', async () => {
    const { repo, service } = setup();
    repo.findOwn.mockResolvedValueOnce(row('n1', NOW)).mockResolvedValueOnce(row('n1', NOW, NOW));
    const result = await service.markRead(patient, 'n1');
    expect(repo.markRead).toHaveBeenCalledWith('p1', 'n1', NOW);
    expect(result.readAt).toBe(NOW.toISOString());
  });

  it("404 for a notification that is not the patient's", async () => {
    const { repo, service } = setup();
    repo.findOwn.mockResolvedValue(null);
    await expect(service.markRead(patient, 'other')).rejects.toBeInstanceOf(NotFoundException);
    // The update is scoped by user id, so it changes nothing for someone else's notification.
    expect(repo.markRead).toHaveBeenCalledWith('p1', 'other', NOW);
  });

  it('marks all read', async () => {
    const { repo, service } = setup();
    await expect(service.markAllRead(patient)).resolves.toEqual({ updated: 3 });
    expect(repo.markAllRead).toHaveBeenCalledWith('p1', NOW);
  });
});
