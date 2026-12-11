import {
  AvailabilitySearchController,
  DoctorAvailabilityController,
} from './availability.controller';
import { AvailabilityQueryDto } from './dto/availability-query.dto';
import { AvailabilitySearchQueryDto } from './dto/availability-search-query.dto';

import type { AvailabilityService } from './availability.service';

const principal = { userId: 'u1', role: 'PATIENT' as const, clinicId: null };

describe('Availability controllers', () => {
  const service = {
    forDoctor: jest.fn().mockResolvedValue({ doctorId: 'd1' }),
    search: jest.fn().mockResolvedValue({ slots: [] }),
  };

  it('passes the caller, the doctor id and the parsed query to the service', async () => {
    const query = Object.assign(new AvailabilityQueryDto(), { days: 3 });
    const controller = new DoctorAvailabilityController(service as unknown as AvailabilityService);
    await expect(controller.get(principal, 'd1', query)).resolves.toEqual({ doctorId: 'd1' });
    expect(service.forDoctor).toHaveBeenCalledWith(principal, 'd1', { days: 3 });
  });

  it('passes the search query to the service', async () => {
    const search = Object.assign(new AvailabilitySearchQueryDto(), { specialty: 'dent' });
    const controller = new AvailabilitySearchController(service as unknown as AvailabilityService);
    await expect(controller.search(principal, search)).resolves.toEqual({
      slots: [],
    });
    expect(service.search).toHaveBeenCalledWith(principal, { specialty: 'dent' });
  });
});
