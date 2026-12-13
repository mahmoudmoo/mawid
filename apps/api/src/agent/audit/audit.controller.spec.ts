import { ROLES_KEY } from '../../auth/decorators/roles.decorator';
import { AgentAuditController } from './audit.controller';
import {
  AdminConversationParamsDto,
  AdminConversationsQueryDto,
} from './dto/admin-conversations.dto';

import type { AgentAuditService } from './audit.service';

const admin = { userId: 'a1', role: 'CLINIC_ADMIN' as const, clinicId: 'c1' };

function setup() {
  const audit = {
    list: jest.fn().mockResolvedValue({ conversations: [], nextCursor: null }),
    get: jest.fn().mockResolvedValue({ id: 'cv1' }),
  };
  return { audit, controller: new AgentAuditController(audit as unknown as AgentAuditService) };
}

describe('AgentAuditController', () => {
  it('lists for the signed-in admin with the query', async () => {
    const { audit, controller } = setup();
    const query = Object.assign(new AdminConversationsQueryDto(), { outcome: 'booked' as const });
    await controller.list(admin, query);
    expect(audit.list).toHaveBeenCalledWith(admin, query);
  });

  it('gets one conversation by path id', async () => {
    const { audit, controller } = setup();
    await controller.get(admin, Object.assign(new AdminConversationParamsDto(), { id: 'cv1' }));
    expect(audit.get).toHaveBeenCalledWith(admin, 'cv1');
  });

  it('is for clinic admins only', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AgentAuditController)).toEqual(['CLINIC_ADMIN']);
  });
});
