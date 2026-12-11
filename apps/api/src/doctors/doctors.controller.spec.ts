import {
  AdminDoctorsController,
  DoctorsController,
  SpecialtiesController,
} from './doctors.controller';
import { CreateDoctorDto } from './dto/create-doctor.dto';
import { DoctorListQueryDto } from './dto/doctor-list-query.dto';
import { LinkUserDto } from './dto/link-user.dto';
import { UpdateDoctorDto } from './dto/update-doctor.dto';

import type { DoctorsService } from './doctors.service';

const principal = { userId: 'u1', role: 'PATIENT' as const, clinicId: null };

function setup() {
  const service = {
    listSpecialties: jest.fn().mockResolvedValue(['s']),
    listBookable: jest.fn().mockResolvedValue(['d']),
    getBookable: jest.fn().mockResolvedValue('d'),
    listForAdmin: jest.fn().mockResolvedValue(['a']),
    create: jest.fn().mockResolvedValue('created'),
    update: jest.fn().mockResolvedValue('updated'),
    linkUser: jest.fn().mockResolvedValue('linked'),
  };
  const s = service as unknown as DoctorsService;
  return {
    service,
    specialties: new SpecialtiesController(s),
    doctors: new DoctorsController(s),
    admin: new AdminDoctorsController(s),
  };
}

describe('doctors controllers', () => {
  it('GET /specialties', async () => {
    const { specialties } = setup();
    await expect(specialties.list()).resolves.toEqual(['s']);
  });

  it('GET /doctors passes the token user and the specialty filter', async () => {
    const { service, doctors } = setup();
    const query = Object.assign(new DoctorListQueryDto(), { specialty: 'dent' });
    await doctors.list(principal, query);
    expect(service.listBookable).toHaveBeenCalledWith(principal, 'dent');
  });

  it('GET /doctors/:id', async () => {
    const { service, doctors } = setup();
    await expect(doctors.get(principal, 'd1')).resolves.toBe('d');
    expect(service.getBookable).toHaveBeenCalledWith(principal, 'd1');
  });

  it('admin routes always scope by the token clinic', async () => {
    const { service, admin } = setup();
    const create = Object.assign(new CreateDoctorDto(), { nameEn: 'x' });
    const update = Object.assign(new UpdateDoctorDto(), { feeEgp: 5 });
    const link = Object.assign(new LinkUserDto(), { email: 'a@b.eg' });

    await admin.list('c1');
    await admin.create('c1', create);
    await admin.update('c1', 'd1', update);
    await admin.linkUser('c1', 'd1', link);

    expect(service.listForAdmin).toHaveBeenCalledWith('c1');
    expect(service.create).toHaveBeenCalledWith('c1', create);
    expect(service.update).toHaveBeenCalledWith('c1', 'd1', update);
    expect(service.linkUser).toHaveBeenCalledWith('c1', 'd1', link);
  });
});
