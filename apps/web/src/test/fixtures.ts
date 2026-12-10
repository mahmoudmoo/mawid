import type { Me } from '@mawid/shared';

export const adminUser: Me = {
  id: 'u-admin',
  fullName: 'Dr. Admin',
  email: 'admin@smilecare.example',
  phone: null,
  role: 'CLINIC_ADMIN',
  clinicId: 'c1',
  locale: 'en',
};

export const patientUser: Me = {
  ...adminUser,
  id: 'u-patient',
  fullName: 'Youssef Ali',
  email: 'youssef.ali@mawid.example',
  role: 'PATIENT',
  clinicId: null,
};
