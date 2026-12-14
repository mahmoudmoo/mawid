import { ForbiddenException, UnauthorizedException } from '@nestjs/common';

import { UsersService } from './users.service';

import type { UserRecord, UsersRepository } from './users.repository';

const row: UserRecord = {
  id: 'u1',
  email: 'ahmed@smilecare.example',
  fullName: 'Ahmed Samir',
  phone: null,
  passwordHash: '$argon2id$secret',
  role: 'DOCTOR',
  clinicId: 'c1',
  locale: 'ar',
  doctor: { id: 'd1' },
};
const principal = { userId: 'u1', role: 'DOCTOR' as const, clinicId: 'c1' };

function setup() {
  const users = {
    findById: jest.fn(),
    updateProfile: jest.fn(),
    isDemo: jest.fn().mockResolvedValue(false),
  };
  return { users, service: new UsersService(users as unknown as UsersRepository) };
}

describe('UsersService', () => {
  it('returns the current user without the password hash, with the doctor link', async () => {
    const { users, service } = setup();
    users.findById.mockResolvedValue(row);

    const me = await service.me(principal);

    expect(users.findById).toHaveBeenCalledWith('u1');
    expect(me).toEqual({
      id: 'u1',
      email: 'ahmed@smilecare.example',
      fullName: 'Ahmed Samir',
      phone: null,
      role: 'DOCTOR',
      clinicId: 'c1',
      locale: 'ar',
      doctorId: 'd1',
    });
    expect(JSON.stringify(me)).not.toContain('argon2');
  });

  it('omits doctorId for accounts without a doctor profile', async () => {
    const { users, service } = setup();
    users.findById.mockResolvedValue({ ...row, role: 'PATIENT', clinicId: null, doctor: null });

    expect(await service.me(principal)).not.toHaveProperty('doctorId');
  });

  it('answers 401 when the user no longer exists', async () => {
    const { users, service } = setup();
    users.findById.mockResolvedValue(null);
    users.updateProfile.mockResolvedValue(null);

    await expect(service.me(principal)).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(service.updateMe(principal, { locale: 'en' })).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('updates the token owner only and returns the new profile', async () => {
    const { users, service } = setup();
    users.updateProfile.mockResolvedValue({ ...row, phone: '+201001234567' });

    const me = await service.updateMe(principal, { phone: '+201001234567' });

    expect(users.updateProfile).toHaveBeenCalledWith('u1', { phone: '+201001234567' });
    expect(me.phone).toBe('+201001234567');
  });

  describe('demo accounts', () => {
    it.each([{ fullName: 'Someone Else' }, { phone: '+201001234567' }, { phone: null }])(
      'refuses to change identity fields (%j) and writes nothing',
      async (input) => {
        const { users, service } = setup();
        users.isDemo.mockResolvedValue(true);

        await expect(service.updateMe(principal, input)).rejects.toMatchObject({
          constructor: ForbiddenException,
          response: { code: 'DEMO_RESTRICTED' },
        });
        expect(users.updateProfile).not.toHaveBeenCalled();
      },
    );

    it('still lets a demo account switch its language', async () => {
      const { users, service } = setup();
      users.isDemo.mockResolvedValue(true);
      users.updateProfile.mockResolvedValue({ ...row, locale: 'en' });

      await expect(service.updateMe(principal, { locale: 'en' })).resolves.toMatchObject({
        locale: 'en',
      });
    });

    it('does not look the account up when only the locale changes', async () => {
      const { users, service } = setup();
      users.updateProfile.mockResolvedValue(row);

      await service.updateMe(principal, { locale: 'en' });

      expect(users.isDemo).not.toHaveBeenCalled();
    });
  });
});
