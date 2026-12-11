import { describe, expect, it } from 'vitest';

import {
  AdminDoctorListSchema,
  AdminDoctorSchema,
  CreateDoctorSchema,
  DoctorListQuerySchema,
  LinkUserSchema,
  SpecialtyListSchema,
  UpdateDoctorSchema,
} from './doctors';

const valid = {
  nameEn: ' Dr. Ahmed Samir ',
  nameAr: 'د. أحمد سمير',
  specialtyKey: 'dent',
  feeEgp: 300,
  visitMinutes: 30,
};

describe('CreateDoctorSchema', () => {
  it('accepts a valid doctor and trims names', () => {
    const parsed = CreateDoctorSchema.parse(valid);
    expect(parsed.nameEn).toBe('Dr. Ahmed Samir');
    expect(parsed.bioEn).toBeUndefined();
  });

  it.each([15, 20, 45, 90])('accepts a %i minute visit', (visitMinutes) => {
    expect(CreateDoctorSchema.safeParse({ ...valid, visitMinutes }).success).toBe(true);
  });

  it.each([0, 10, 14, 17, 95, 100, 30.5, '30'])('rejects a %s minute visit', (visitMinutes) => {
    const result = CreateDoctorSchema.safeParse({ ...valid, visitMinutes });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.message).toBe('visitMinutesInvalid');
  });

  it.each([0, -5, 1.5, 100_001, '300'])('rejects a fee of %s', (feeEgp) => {
    const result = CreateDoctorSchema.safeParse({ ...valid, feeEgp });
    expect(result.error?.issues[0]?.message).toBe('feeInvalid');
  });

  it('rejects short names and bad specialty keys', () => {
    expect(CreateDoctorSchema.safeParse({ ...valid, nameEn: 'D' }).success).toBe(false);
    expect(CreateDoctorSchema.safeParse({ ...valid, specialtyKey: 'Dent Care' }).success).toBe(
      false,
    );
  });

  it('strips fields the client must not set', () => {
    const parsed = CreateDoctorSchema.parse({
      ...valid,
      clinicId: 'other',
      userId: 'u1',
      acceptingBookings: false,
    });
    expect(parsed).not.toHaveProperty('clinicId');
    expect(parsed).not.toHaveProperty('userId');
    expect(parsed).not.toHaveProperty('acceptingBookings');
  });
});

describe('UpdateDoctorSchema', () => {
  it('accepts a partial update', () => {
    expect(UpdateDoctorSchema.parse({ acceptingBookings: false })).toEqual({
      acceptingBookings: false,
    });
  });

  it('requires at least one field', () => {
    const result = UpdateDoctorSchema.safeParse({});
    expect(result.error?.issues[0]?.message).toBe('nothingToUpdate');
  });

  it('applies the same fee and visit rules', () => {
    expect(UpdateDoctorSchema.safeParse({ visitMinutes: 33 }).success).toBe(false);
    expect(UpdateDoctorSchema.safeParse({ feeEgp: 0 }).success).toBe(false);
  });
});

describe('LinkUserSchema', () => {
  it('normalises the email', () => {
    expect(LinkUserSchema.parse({ email: ' Ahmed@Smilecare.Example ' }).email).toBe(
      'ahmed@smilecare.example',
    );
  });

  it('rejects a malformed email', () => {
    expect(LinkUserSchema.safeParse({ email: 'nope' }).success).toBe(false);
  });
});

describe('DoctorListQuerySchema', () => {
  it('allows no filter or a slug, rejects anything else', () => {
    expect(DoctorListQuerySchema.parse({})).toEqual({});
    expect(DoctorListQuerySchema.parse({ specialty: 'dent' })).toEqual({ specialty: 'dent' });
    expect(DoctorListQuerySchema.safeParse({ specialty: "x'; --" }).success).toBe(false);
  });
});

describe('AdminDoctorSchema', () => {
  it('describes the admin view', () => {
    const doctor = {
      id: 'd1',
      nameEn: 'A',
      nameAr: 'ب',
      specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
      bioEn: '',
      bioAr: '',
      feeEgp: 300,
      visitMinutes: 30,
      ratingAvg: 0,
      ratingCount: 0,
      acceptingBookings: true,
      linkedUser: null,
      workingHours: [{ weekday: 0, start: '16:00', end: '20:00' }],
    };
    expect(AdminDoctorSchema.parse(doctor)).toEqual(doctor);
  });
});

describe('list schemas', () => {
  it('parse arrays of the item schemas', () => {
    expect(AdminDoctorListSchema.parse([])).toEqual([]);
    expect(SpecialtyListSchema.parse([{ key: 'dent', nameEn: 'D', nameAr: 'أ' }])).toHaveLength(1);
  });
});
