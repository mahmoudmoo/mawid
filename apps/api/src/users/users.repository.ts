import { Injectable } from '@nestjs/common';

import type { Locale, Role } from '@mawid/shared';

import { isUniqueViolation } from '../database/prisma-errors';
import { PrismaService } from '../database/prisma.service';
import { Prisma } from '../generated/prisma/client';

/** The fields auth and `/me` need about a user. `passwordHash` never leaves the auth service. */
export interface UserRecord {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  passwordHash: string | null;
  role: Role;
  clinicId: string | null;
  locale: Locale;
  doctor: { id: string } | null;
}

export interface NewPatient {
  fullName: string;
  /** Already normalised (trimmed, lower-cased). */
  email: string;
  passwordHash: string;
  locale: Locale;
}

export interface ProfileChanges {
  fullName?: string | undefined;
  phone?: string | null | undefined;
  locale?: Locale | undefined;
}

/** Thrown by `createPatient` when the email is already registered. */
export class EmailTakenError extends Error {
  constructor() {
    super('Email already registered');
    this.name = 'EmailTakenError';
  }
}

/** Columns of a `UserRecord`; shared with the auth-identity repository. */
export const USER_RECORD_SELECT = {
  id: true,
  email: true,
  fullName: true,
  phone: true,
  passwordHash: true,
  role: true,
  clinicId: true,
  locale: true,
  doctor: { select: { id: true } },
} satisfies Prisma.UserSelect;

/** Database access for users (module pattern: the only layer that touches Prisma). */
@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByEmail(email: string): Promise<UserRecord | null> {
    return this.prisma.user.findUnique({ where: { email }, select: USER_RECORD_SELECT });
  }

  findById(id: string): Promise<UserRecord | null> {
    return this.prisma.user.findUnique({ where: { id }, select: USER_RECORD_SELECT });
  }

  /** The seeded demo login of a role (MAW-25); `null` when the database was never seeded. */
  findDemoByRole(role: Role): Promise<UserRecord | null> {
    return this.prisma.user.findFirst({
      where: { isDemo: true, role },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      select: USER_RECORD_SELECT,
    });
  }

  /** Whether the account is one of the restricted public demo logins. */
  async isDemo(id: string): Promise<boolean> {
    const user = await this.prisma.user.findUnique({ where: { id }, select: { isDemo: true } });
    return user?.isDemo ?? false;
  }

  /**
   * Creates a `PATIENT` account. The role is hard-coded here, not passed in, so no caller can
   * ever create staff through signup (privilege escalation, Standards §10).
   *
   * @throws EmailTakenError when the unique email constraint fires. Checking first and inserting
   * second would race two concurrent signups; the constraint is the source of truth.
   */
  async createPatient(patient: NewPatient): Promise<UserRecord> {
    try {
      return await this.prisma.user.create({
        data: { ...patient, role: 'PATIENT', clinicId: null },
        select: USER_RECORD_SELECT,
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new EmailTakenError();
      }
      throw error;
    }
  }

  /**
   * Updates the user's own profile fields. `id` comes from the access token, so a user can only
   * ever change their own row; role, clinic and email are not updatable here.
   *
   * @returns the updated user, or `null` when the user no longer exists.
   */
  async updateProfile(id: string, changes: ProfileChanges): Promise<UserRecord | null> {
    // Spelled out so an absent field is left alone (and never written as NULL).
    const data: Prisma.UserUpdateManyMutationInput = {
      ...(changes.fullName === undefined ? {} : { fullName: changes.fullName }),
      ...(changes.phone === undefined ? {} : { phone: changes.phone }),
      ...(changes.locale === undefined ? {} : { locale: changes.locale }),
    };
    const { count } = await this.prisma.user.updateMany({ where: { id }, data });
    return count === 1 ? this.findById(id) : null;
  }
}
