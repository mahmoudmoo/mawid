import { GUARDS_METADATA } from '@nestjs/common/constants';

import { IS_PUBLIC_KEY } from '../auth/decorators/public.decorator';
import { ROLES_KEY } from '../auth/decorators/roles.decorator';
import { UserThrottlerGuard } from '../bookings/user-throttler.guard';
import { AgentActionsController } from './agent-actions.controller';
import { AgentActionParamsDto } from './dto/agent-action-params.dto';

import type { AgentActionsService } from './agent-actions.service';

const patient = { userId: 'p1', role: 'PATIENT' as const, clinicId: null };
const params = Object.assign(new AgentActionParamsDto(), { id: 'act1' });

function setup() {
  const actions = {
    confirm: jest.fn().mockResolvedValue({ action: { id: 'act1' }, booking: { id: 'b1' } }),
    dismiss: jest.fn().mockResolvedValue({ action: { id: 'act1' } }),
  };
  return {
    actions,
    controller: new AgentActionsController(actions as unknown as AgentActionsService),
  };
}

describe('AgentActionsController', () => {
  it('confirms as the signed-in patient', async () => {
    const { actions, controller } = setup();
    await expect(controller.confirm(patient, params)).resolves.toEqual({
      action: { id: 'act1' },
      booking: { id: 'b1' },
    });
    expect(actions.confirm).toHaveBeenCalledWith(patient, 'act1');
  });

  it('dismisses as the signed-in patient', async () => {
    const { actions, controller } = setup();
    await controller.dismiss(patient, params);
    expect(actions.dismiss).toHaveBeenCalledWith(patient, 'act1');
  });

  it('is for patients only, per-user throttled, and never public', () => {
    expect(Reflect.getMetadata(ROLES_KEY, AgentActionsController)).toEqual(['PATIENT']);
    expect(Reflect.getMetadata(GUARDS_METADATA, AgentActionsController)).toEqual([
      UserThrottlerGuard,
    ]);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, AgentActionsController)).toBeUndefined();
  });
});
