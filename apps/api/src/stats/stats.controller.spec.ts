import { OverviewQueryDto } from './dto/overview-query.dto';
import { AdminStatsController, DoctorStatsController } from './stats.controller';

import type { StatsService } from './stats.service';

const admin = { userId: 'a1', role: 'CLINIC_ADMIN' as const, clinicId: 'c1' };
const doctor = { userId: 'u1', role: 'DOCTOR' as const, clinicId: 'c1' };

describe('stats controllers', () => {
  it('passes the admin and the parsed week to the service', async () => {
    const service = { overview: jest.fn().mockResolvedValue({ week: '2026-W50' }) };
    const controller = new AdminStatsController(service as unknown as StatsService);
    const query = Object.assign(new OverviewQueryDto(), { week: '2026-W50' });
    await expect(controller.overview(admin, query)).resolves.toEqual({ week: '2026-W50' });
    expect(service.overview).toHaveBeenCalledWith(admin, { week: '2026-W50' });
  });

  it("asks for the signed-in doctor's week without any id from the request", async () => {
    const service = { doctorWeek: jest.fn().mockResolvedValue({ bookings: 3 }) };
    const controller = new DoctorStatsController(service as unknown as StatsService);
    await expect(controller.week(doctor)).resolves.toEqual({ bookings: 3 });
    expect(service.doctorWeek).toHaveBeenCalledWith(doctor);
  });
});
