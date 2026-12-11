import { CalendarController } from './calendar.controller';
import { CalendarQueryDto } from './dto/calendar-query.dto';

import type { CalendarService } from './calendar.service';

const admin = { userId: 'a1', role: 'CLINIC_ADMIN' as const, clinicId: 'c1' };

describe('CalendarController', () => {
  it('passes the admin and the parsed query to the service', async () => {
    const service = { day: jest.fn().mockResolvedValue({ doctors: [] }) };
    const controller = new CalendarController(service as unknown as CalendarService);
    const query = Object.assign(new CalendarQueryDto(), { date: '2026-12-13' });
    await expect(controller.day(admin, query)).resolves.toEqual({ doctors: [] });
    expect(service.day).toHaveBeenCalledWith(admin, { date: '2026-12-13' });
  });
});
