// Must stay first: sets the env that ConfigModule validates when AppModule is loaded.
import '../app-env';

import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import {
  AdminDoctorSchema,
  ApiErrorSchema,
  DoctorSchema,
  MobileSessionSchema,
  SpecialtySchema,
} from '@mawid/shared';

import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { PasswordHasher } from '../../src/auth/password-hasher';
import { useTestDatabase } from '../db';
import {
  createClinic,
  createClinicAdmin,
  createDoctor,
  createSpecialty,
  createUser,
} from '../factories';

import type { App } from 'supertest/types';

const PASSWORD = 'correct horse battery';

describe('Doctors and specialties (integration)', () => {
  const db = useTestDatabase();
  let passwordHash: string;
  let app: INestApplication;
  const server = (): App => app.getHttpServer() as App;

  beforeAll(async () => {
    passwordHash = await new PasswordHasher().hash(PASSWORD);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  /** Signs in over the mobile (bearer) flow and returns request builders carrying the token. */
  async function as(email: string) {
    const res = await request(server())
      .post('/auth/login')
      .set('X-Client', 'mobile')
      .send({ email, password: PASSWORD })
      .expect(200);
    const token = MobileSessionSchema.parse(res.body).accessToken;
    const auth = (r: request.Test) =>
      r.set('X-Client', 'mobile').set('Authorization', `Bearer ${token}`);
    return {
      get: (path: string) => auth(request(server()).get(path)),
      post: (path: string) => auth(request(server()).post(path)),
      patch: (path: string) => auth(request(server()).patch(path)),
    };
  }

  async function world() {
    const clinicA = await createClinic(db.prisma);
    const clinicB = await createClinic(db.prisma);
    const dent = await createSpecialty(db.prisma, {
      key: 'dent',
      nameEn: 'Dentistry',
      nameAr: 'أسنان',
    });
    const derm = await createSpecialty(db.prisma, {
      key: 'derm',
      nameEn: 'Dermatology',
      nameAr: 'جلدية',
    });
    const adminA = await createClinicAdmin(db.prisma, clinicA.id, { passwordHash });
    const adminB = await createClinicAdmin(db.prisma, clinicB.id, { passwordHash });
    const patient = await createUser(db.prisma, { passwordHash });
    const doctorA = await createDoctor(db.prisma, clinicA.id, {
      specialtyId: dent.id,
      nameEn: 'A Doc',
    });
    const hiddenA = await createDoctor(db.prisma, clinicA.id, {
      specialtyId: derm.id,
      nameEn: 'B Hidden',
      acceptingBookings: false,
    });
    const doctorB = await createDoctor(db.prisma, clinicB.id, {
      specialtyId: dent.id,
      nameEn: 'C Other',
    });
    return { clinicA, clinicB, dent, derm, adminA, adminB, patient, doctorA, hiddenA, doctorB };
  }

  describe('GET /specialties', () => {
    it('is public and bilingual', async () => {
      await world();
      const res = await request(server()).get('/specialties').expect(200);
      const list = (res.body as unknown[]).map((item) => SpecialtySchema.parse(item));
      expect(list.map((s) => s.key)).toEqual(['dent', 'derm']);
      expect(list[0]).toEqual({ key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' });
    });
  });

  describe('GET /doctors', () => {
    it('needs a signed-in user', async () => {
      await request(server()).get('/doctors').expect(401);
      await request(server()).get('/doctors/x').expect(401);
    });

    it('shows patients only accepting doctors, with public fields only', async () => {
      const w = await world();
      const patient = await as(w.patient.email);

      const res = await patient.get('/doctors').expect(200);

      const list = (res.body as unknown[]).map((item) => DoctorSchema.parse(item));
      expect(list.map((d) => d.nameEn)).toEqual(['A Doc', 'C Other']);
      const first = (res.body as Record<string, unknown>[])[0] ?? {};
      expect(first).not.toHaveProperty('acceptingBookings');
      expect(first).not.toHaveProperty('userId');
      expect(first).not.toHaveProperty('clinicId');
      expect(first).not.toHaveProperty('linkedUser');
    });

    it('filters by specialty and returns an empty list for an unknown one', async () => {
      const w = await world();
      const patient = await as(w.patient.email);

      const dent = await patient.get('/doctors?specialty=dent').expect(200);
      expect(
        (dent.body as { specialty: { key: string } }[]).every((d) => d.specialty.key === 'dent'),
      ).toBe(true);
      const derm = await patient.get('/doctors?specialty=derm').expect(200);
      expect(derm.body).toEqual([]); // the only derm doctor is not accepting bookings
      const none = await patient.get('/doctors?specialty=zzz').expect(200);
      expect(none.body).toEqual([]);
    });

    it('rejects a malformed specialty filter with 400', async () => {
      const w = await world();
      const patient = await as(w.patient.email);
      const res = await patient.get("/doctors?specialty=x';--").expect(400);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
    });

    it('keeps staff inside their own clinic', async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      const res = await admin.get('/doctors').expect(200);
      expect((res.body as { nameEn: string }[]).map((d) => d.nameEn)).toEqual(['A Doc']);
      await admin.get(`/doctors/${w.doctorB.id}`).expect(404);
    });
  });

  describe('GET /doctors/:id', () => {
    it('returns an accepting doctor', async () => {
      const w = await world();
      const patient = await as(w.patient.email);
      const res = await patient.get(`/doctors/${w.doctorA.id}`).expect(200);
      expect(DoctorSchema.parse(res.body).id).toBe(w.doctorA.id);
    });

    it('404s a doctor who is not accepting bookings or does not exist', async () => {
      const w = await world();
      const patient = await as(w.patient.email);
      const res = await patient.get(`/doctors/${w.hiddenA.id}`).expect(404);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('NOT_FOUND');
      await patient.get('/doctors/does-not-exist').expect(404);
    });
  });

  describe('admin endpoints: authorization', () => {
    const calls: [string, string][] = [
      ['get', '/admin/doctors'],
      ['post', '/admin/doctors'],
      ['patch', '/admin/doctors/x'],
      ['post', '/admin/doctors/x/link-user'],
    ];

    it.each(calls)('%s %s needs a token (401)', async (method, path) => {
      const req = request(server());
      const call =
        method === 'get' ? req.get(path) : method === 'post' ? req.post(path) : req.patch(path);
      await call.set('X-Client', 'mobile').expect(401);
    });

    it.each(calls)('%s %s is forbidden to patients and doctors (403)', async (method, path) => {
      const w = await world();
      const doctorUser = await createUser(db.prisma, {
        passwordHash,
        role: 'DOCTOR',
        clinicId: w.clinicA.id,
      });
      for (const email of [w.patient.email, doctorUser.email]) {
        const session = await as(email);
        const res = await session[method as 'get'](path).send({}).expect(403);
        expect(ApiErrorSchema.parse(res.body).error.code).toBe('FORBIDDEN');
      }
    });
  });

  describe('GET /admin/doctors', () => {
    it("lists every doctor of the admin's clinic, including non-accepting, never another clinic's", async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      const res = await admin.get('/admin/doctors').expect(200);
      const list = (res.body as unknown[]).map((item) => AdminDoctorSchema.parse(item));
      expect(list.map((d) => d.nameEn)).toEqual(['A Doc', 'B Hidden']);
      expect(list[1]?.acceptingBookings).toBe(false);
    });
  });

  describe('POST /admin/doctors', () => {
    const body = {
      nameEn: 'Dr. New',
      nameAr: 'د. جديد',
      specialtyKey: 'dent',
      feeEgp: 350,
      visitMinutes: 45,
      bioEn: 'Hello',
    };

    it('creates an accepting doctor in the admin clinic, ignoring clinicId from the body', async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      const res = await admin
        .post('/admin/doctors')
        .send({ ...body, clinicId: w.clinicB.id, userId: w.patient.id, acceptingBookings: false })
        .expect(201);

      const created = AdminDoctorSchema.parse(res.body);
      expect(created).toMatchObject({
        nameEn: 'Dr. New',
        visitMinutes: 45,
        feeEgp: 350,
        acceptingBookings: true,
        linkedUser: null,
      });
      const row = await db.prisma.doctor.findUniqueOrThrow({ where: { id: created.id } });
      expect(row).toMatchObject({ clinicId: w.clinicA.id, userId: null, bioAr: '' });
    });

    it.each([
      ['visit length off the 5-minute step', { visitMinutes: 33 }],
      ['visit length below 15', { visitMinutes: 10 }],
      ['visit length above 90', { visitMinutes: 95 }],
      ['zero fee', { feeEgp: 0 }],
      ['fractional fee', { feeEgp: 10.5 }],
      ['short name', { nameEn: 'D' }],
      ['unknown specialty', { specialtyKey: 'nope' }],
    ])('400s %s', async (_label, patch) => {
      const w = await world();
      const admin = await as(w.adminA.email);
      const res = await admin
        .post('/admin/doctors')
        .send({ ...body, ...patch })
        .expect(400);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('VALIDATION_ERROR');
      expect(await db.prisma.doctor.count()).toBe(3);
    });
  });

  describe('PATCH /admin/doctors/:id', () => {
    it('updates fields and toggles acceptingBookings, which hides the doctor from patients', async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      const patient = await as(w.patient.email);

      const res = await admin
        .patch(`/admin/doctors/${w.doctorA.id}`)
        .send({ feeEgp: 500, visitMinutes: 20, specialtyKey: 'derm', acceptingBookings: false })
        .expect(200);

      expect(AdminDoctorSchema.parse(res.body)).toMatchObject({
        feeEgp: 500,
        visitMinutes: 20,
        acceptingBookings: false,
        specialty: { key: 'derm' },
      });
      await patient.get(`/doctors/${w.doctorA.id}`).expect(404);

      await admin
        .patch(`/admin/doctors/${w.doctorA.id}`)
        .send({ acceptingBookings: true })
        .expect(200);
      await patient.get(`/doctors/${w.doctorA.id}`).expect(200);
    });

    it('400s an empty body, a bad value and an unknown specialty', async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      await admin.patch(`/admin/doctors/${w.doctorA.id}`).send({}).expect(400);
      await admin.patch(`/admin/doctors/${w.doctorA.id}`).send({ visitMinutes: 7 }).expect(400);
      await admin
        .patch(`/admin/doctors/${w.doctorA.id}`)
        .send({ specialtyKey: 'nope' })
        .expect(400);
    });

    it("404s another clinic's doctor and leaves it untouched", async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      const res = await admin
        .patch(`/admin/doctors/${w.doctorB.id}`)
        .send({ feeEgp: 1 })
        .expect(404);
      expect(ApiErrorSchema.parse(res.body).error.code).toBe('NOT_FOUND');
      expect(
        (await db.prisma.doctor.findUniqueOrThrow({ where: { id: w.doctorB.id } })).feeEgp,
      ).toBe(300);
      await admin.patch('/admin/doctors/unknown').send({ feeEgp: 1 }).expect(404);
    });
  });

  describe('POST /admin/doctors/:id/link-user', () => {
    it('promotes the patient to DOCTOR of this clinic and links the profile', async () => {
      const w = await world();
      const admin = await as(w.adminA.email);

      const res = await admin
        .post(`/admin/doctors/${w.doctorA.id}/link-user`)
        .send({ email: ` ${w.patient.email.toUpperCase()} ` })
        .expect(200);

      expect(AdminDoctorSchema.parse(res.body).linkedUser).toEqual({
        email: w.patient.email,
        fullName: w.patient.fullName,
      });
      const user = await db.prisma.user.findUniqueOrThrow({ where: { id: w.patient.id } });
      expect(user).toMatchObject({ role: 'DOCTOR', clinicId: w.clinicA.id });
      expect(
        (await db.prisma.doctor.findUniqueOrThrow({ where: { id: w.doctorA.id } })).userId,
      ).toBe(w.patient.id);
      // The new doctor's /me reflects the link.
      const me = await (await as(w.patient.email)).get('/me').expect(200);
      expect(me.body).toMatchObject({ role: 'DOCTOR', doctorId: w.doctorA.id });
    });

    it('409 USER_ALREADY_LINKED when the profile already has a login', async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      const other = await createUser(db.prisma, { passwordHash });
      await admin
        .post(`/admin/doctors/${w.doctorA.id}/link-user`)
        .send({ email: w.patient.email })
        .expect(200);

      const res = await admin
        .post(`/admin/doctors/${w.doctorA.id}/link-user`)
        .send({ email: other.email })
        .expect(409);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('USER_ALREADY_LINKED');
      expect((await db.prisma.user.findUniqueOrThrow({ where: { id: other.id } })).role).toBe(
        'PATIENT',
      );
    });

    it('409 USER_ALREADY_LINKED when the account already logs in as a doctor', async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      const second = await createDoctor(db.prisma, w.clinicA.id, { specialtyId: w.dent.id });
      await admin
        .post(`/admin/doctors/${w.doctorA.id}/link-user`)
        .send({ email: w.patient.email })
        .expect(200);

      const res = await admin
        .post(`/admin/doctors/${second.id}/link-user`)
        .send({ email: w.patient.email })
        .expect(409);

      expect(ApiErrorSchema.parse(res.body).error.code).toBe('USER_ALREADY_LINKED');
      expect(
        (await db.prisma.doctor.findUniqueOrThrow({ where: { id: second.id } })).userId,
      ).toBeNull();
    });

    it('never demotes or re-homes an admin: 409 and nothing changes', async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      await admin
        .post(`/admin/doctors/${w.doctorA.id}/link-user`)
        .send({ email: w.adminB.email })
        .expect(409);
      const row = await db.prisma.user.findUniqueOrThrow({ where: { id: w.adminB.id } });
      expect(row).toMatchObject({ role: 'CLINIC_ADMIN', clinicId: w.clinicB.id });
      expect(
        (await db.prisma.doctor.findUniqueOrThrow({ where: { id: w.doctorA.id } })).userId,
      ).toBeNull();
    });

    it("404s an unknown email and another clinic's doctor", async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      await admin
        .post(`/admin/doctors/${w.doctorA.id}/link-user`)
        .send({ email: 'ghost@mawid.example' })
        .expect(404);
      await admin
        .post(`/admin/doctors/${w.doctorB.id}/link-user`)
        .send({ email: w.patient.email })
        .expect(404);
      expect((await db.prisma.user.findUniqueOrThrow({ where: { id: w.patient.id } })).role).toBe(
        'PATIENT',
      );
    });

    it('400s a malformed email', async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      await admin
        .post(`/admin/doctors/${w.doctorA.id}/link-user`)
        .send({ email: 'nope' })
        .expect(400);
    });

    it('lets only one of two concurrent links win', async () => {
      const w = await world();
      const admin = await as(w.adminA.email);
      const other = await createUser(db.prisma, { passwordHash });

      const results = await Promise.all([
        admin.post(`/admin/doctors/${w.doctorA.id}/link-user`).send({ email: w.patient.email }),
        admin.post(`/admin/doctors/${w.doctorA.id}/link-user`).send({ email: other.email }),
      ]);

      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
      const doctors = await db.prisma.user.count({ where: { role: 'DOCTOR' } });
      expect(doctors).toBe(1);
    });
  });
});
