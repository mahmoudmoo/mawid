import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { NotificationParamsDto, NotificationsQueryDto } from './dto/notifications.dto';
import { NotificationsController } from './notifications.controller';

import type { NotificationsService } from './notifications.service';

const patient = { userId: 'p1', role: 'PATIENT' as const, clinicId: null };

function setup() {
  const service = {
    list: jest.fn().mockResolvedValue({ notifications: [], nextCursor: null }),
    unreadCount: jest.fn().mockResolvedValue({ count: 2 }),
    markRead: jest.fn().mockResolvedValue({ id: 'n1' }),
    markAllRead: jest.fn().mockResolvedValue({ updated: 3 }),
  };
  return {
    service,
    controller: new NotificationsController(service as unknown as NotificationsService),
  };
}

describe('NotificationsController', () => {
  it('lists for the signed-in patient with the cursor', async () => {
    const { service, controller } = setup();
    const query = Object.assign(new NotificationsQueryDto(), { cursor: 'abc' });
    await controller.list(patient, query);
    expect(service.list).toHaveBeenCalledWith(patient, query);
  });

  it('answers the unread count and read-all for the signed-in patient', async () => {
    const { service, controller } = setup();
    await expect(controller.unreadCount(patient)).resolves.toEqual({ count: 2 });
    await expect(controller.readAll(patient)).resolves.toEqual({ updated: 3 });
    expect(service.unreadCount).toHaveBeenCalledWith(patient);
    expect(service.markAllRead).toHaveBeenCalledWith(patient);
  });

  it('marks one read by path id', async () => {
    const { service, controller } = setup();
    await controller.read(patient, Object.assign(new NotificationParamsDto(), { id: 'n1' }));
    expect(service.markRead).toHaveBeenCalledWith(patient, 'n1');
  });

  it('is for patients only', () => {
    expect(Reflect.getMetadata(ROLES_KEY, NotificationsController)).toEqual(['PATIENT']);
  });
});
