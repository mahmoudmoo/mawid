import type { Me } from '@mawid/shared';

import type { UserRecord } from './users.repository';

/**
 * Maps a user row to the public `/me` shape. `passwordHash` is dropped here, by construction, and
 * `doctorId` is only present for accounts linked to a doctor profile.
 */
export function toMe(user: UserRecord): Me {
  const me: Me = {
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    phone: user.phone,
    role: user.role,
    clinicId: user.clinicId,
    locale: user.locale,
  };
  if (user.doctor) {
    me.doctorId = user.doctor.id;
  }
  return me;
}
