import { CreateTimeOffDto } from './dto/create-time-off.dto';
import { ReplaceHoursDto } from './dto/replace-hours.dto';
import { AdminScheduleController, DoctorTimeOffController } from './schedule.controller';

import type { ScheduleService } from './schedule.service';

const principal = { userId: 'u1', role: 'DOCTOR' as const, clinicId: 'c1' };
const target = { doctorId: 'd1', timeZone: 'Africa/Cairo' };

function setup() {
  const service = {
    adminTarget: jest.fn().mockResolvedValue(target),
    ownTarget: jest.fn().mockResolvedValue(target),
    getHours: jest.fn().mockResolvedValue('hours'),
    replaceHours: jest.fn().mockResolvedValue('replaced'),
    listTimeOff: jest.fn().mockResolvedValue('list'),
    timeOffDays: jest.fn().mockResolvedValue('days'),
    createTimeOff: jest.fn().mockResolvedValue('created'),
    deleteTimeOff: jest.fn().mockResolvedValue(undefined),
  };
  const s = service as unknown as ScheduleService;
  return { service, admin: new AdminScheduleController(s), doctor: new DoctorTimeOffController(s) };
}

const block = { startsAt: '2026-12-12T16:00:00+02:00', endsAt: '2026-12-12T18:00:00+02:00' };

describe('schedule controllers', () => {
  describe('admin', () => {
    it('scopes every call by the token clinic and the path doctor', async () => {
      const { service, admin } = setup();
      await expect(admin.hours('c1', 'd1')).resolves.toBe('hours');
      await expect(admin.listTimeOff('c1', 'd1')).resolves.toBe('list');
      await expect(admin.timeOffDays('c1', 'd1')).resolves.toBe('days');
      expect(service.adminTarget).toHaveBeenCalledTimes(3);
      expect(service.adminTarget).toHaveBeenCalledWith('c1', 'd1');
    });

    it('PUT hours', async () => {
      const { service, admin } = setup();
      const body = Object.assign(new ReplaceHoursDto(), []) as ReplaceHoursDto;
      await expect(admin.replaceHours('c1', 'd1', body)).resolves.toBe('replaced');
      expect(service.replaceHours).toHaveBeenCalledWith(target, body);
    });

    it('POST and DELETE time off', async () => {
      const { service, admin } = setup();
      const body = Object.assign(new CreateTimeOffDto(), block);
      await expect(admin.createTimeOff('c1', 'd1', body)).resolves.toBe('created');
      await admin.deleteTimeOff('c1', 'd1', 't1');
      expect(service.createTimeOff).toHaveBeenCalledWith(target, body);
      expect(service.deleteTimeOff).toHaveBeenCalledWith(target, 't1');
    });
  });

  describe('doctor', () => {
    it('acts only on the profile of the token user', async () => {
      const { service, doctor } = setup();
      const body = Object.assign(new CreateTimeOffDto(), block);
      await expect(doctor.list(principal)).resolves.toBe('list');
      await expect(doctor.days(principal)).resolves.toBe('days');
      await expect(doctor.create(principal, body)).resolves.toBe('created');
      await doctor.remove(principal, 't1');
      expect(service.ownTarget).toHaveBeenCalledTimes(4);
      expect(service.ownTarget).toHaveBeenCalledWith(principal);
      expect(service.deleteTimeOff).toHaveBeenCalledWith(target, 't1');
    });
  });
});
