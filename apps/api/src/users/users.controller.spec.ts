import { UnauthorizedException } from '@nestjs/common';

import { UpdateMeDto } from './dto/update-me.dto';
import { UsersController } from './users.controller';

import type { UsersService } from './users.service';

const principal = { userId: 'u1', role: 'PATIENT' as const, clinicId: null };
const me = {
  id: 'u1',
  fullName: 'Youssef Ali',
  email: 'youssef@mawid.example',
  phone: null,
  role: 'PATIENT' as const,
  clinicId: null,
  locale: 'ar' as const,
};

function setup() {
  const users = { me: jest.fn().mockResolvedValue(me), updateMe: jest.fn().mockResolvedValue(me) };
  return { users, controller: new UsersController(users as unknown as UsersService) };
}

describe('UsersController', () => {
  it('GET /me asks the service for the token user', async () => {
    const { users, controller } = setup();

    await expect(controller.me(principal)).resolves.toBe(me);
    expect(users.me).toHaveBeenCalledWith(principal);
  });

  it('PATCH /me passes the validated body for the token user', async () => {
    const { users, controller } = setup();
    const body = Object.assign(new UpdateMeDto(), { locale: 'en' });

    await controller.update(principal, body);

    expect(users.updateMe).toHaveBeenCalledWith(principal, body);
  });

  it('propagates 401 from the service', async () => {
    const { users, controller } = setup();
    users.me.mockRejectedValue(new UnauthorizedException());

    await expect(controller.me(principal)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
