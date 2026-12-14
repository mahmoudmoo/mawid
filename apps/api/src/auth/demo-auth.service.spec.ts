import { NotFoundException } from '@nestjs/common';

import { DemoAuthService } from './demo-auth.service';

import type { AppConfigService } from '../config/app-config.service';
import type { UsersRepository } from '../users/users.repository';
import type { AuthResult, AuthService } from './auth.service';

const result = { user: { id: 'u1' }, tokens: { accessToken: 'jwt' } } as unknown as AuthResult;

function setup(demoMode: boolean) {
  const config = { get: jest.fn().mockReturnValue(demoMode) };
  const users = { findDemoByRole: jest.fn().mockResolvedValue({ id: 'u1', role: 'DOCTOR' }) };
  const auth = { startSession: jest.fn().mockResolvedValue(result) };
  const service = new DemoAuthService(
    config as unknown as AppConfigService,
    users as unknown as UsersRepository,
    auth as unknown as AuthService,
  );
  return { config, users, auth, service };
}

describe('DemoAuthService', () => {
  describe('demo mode on', () => {
    it.each(['PATIENT', 'DOCTOR', 'CLINIC_ADMIN'] as const)(
      'starts a session for the seeded %s account',
      async (role) => {
        const { config, users, auth, service } = setup(true);

        await expect(service.signIn(role)).resolves.toBe(result);
        expect(config.get).toHaveBeenCalledWith('DEMO_MODE');
        expect(users.findDemoByRole).toHaveBeenCalledWith(role);
        expect(auth.startSession).toHaveBeenCalledWith({ id: 'u1', role: 'DOCTOR' });
      },
    );

    it('answers 404 when the database holds no demo account for the role', async () => {
      const { users, auth, service } = setup(true);
      users.findDemoByRole.mockResolvedValue(null);

      await expect(service.signIn('PATIENT')).rejects.toBeInstanceOf(NotFoundException);
      expect(auth.startSession).not.toHaveBeenCalled();
    });

    it('reports the three roles', () => {
      expect(setup(true).service.status()).toEqual({
        enabled: true,
        roles: ['PATIENT', 'DOCTOR', 'CLINIC_ADMIN'],
      });
    });
  });

  describe('demo mode off (the default)', () => {
    it('answers 404 NOT_FOUND to sign-in without touching the database or issuing tokens', async () => {
      const { users, auth, service } = setup(false);

      await expect(service.signIn('CLINIC_ADMIN')).rejects.toMatchObject({
        constructor: NotFoundException,
        response: { code: 'NOT_FOUND' },
      });
      expect(users.findDemoByRole).not.toHaveBeenCalled();
      expect(auth.startSession).not.toHaveBeenCalled();
    });

    it('answers 404 to the status probe', () => {
      expect(() => setup(false).service.status()).toThrow(NotFoundException);
    });
  });
});
