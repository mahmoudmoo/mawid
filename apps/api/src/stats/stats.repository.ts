import { Injectable } from '@nestjs/common';

import { type AssistantTopic } from '@mawid/shared';

import { PrismaService } from '../database/prisma.service';

import type { BookingSource, BookingStatus } from '../generated/prisma/client';

/** A half-open instant range `[startsAt, endsAt)`. */
export interface Window {
  startsAt: Date;
  endsAt: Date;
}

export interface StatusSourceCount {
  status: BookingStatus;
  source: BookingSource;
  count: number;
}

export interface TodayBookingRecord {
  id: string;
  startsAt: Date;
  status: BookingStatus;
  source: BookingSource;
  patientName: string | null;
  patient: { fullName: string };
  doctor: { id: string; nameEn: string; nameAr: string };
}

/**
 * Database access of the statistics (module pattern: the only Prisma layer).
 *
 * Every number is an aggregate computed by the database; rows are never pulled into the
 * service to be counted. Each method takes the clinic (and, for a doctor, the doctor) from the
 * authenticated principal, so one clinic's numbers can never include another's rows.
 */
@Injectable()
export class StatsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async clinicTimeZone(clinicId: string): Promise<string | null> {
    const clinic = await this.prisma.clinic.findUnique({
      where: { id: clinicId },
      select: { timeZone: true },
    });
    return clinic?.timeZone ?? null;
  }

  /** The doctor profile linked to a login, with its clinic's zone. */
  findDoctorByUser(userId: string) {
    return this.prisma.doctor.findUnique({
      where: { userId },
      select: { id: true, clinicId: true, clinic: { select: { timeZone: true } } },
    });
  }

  /** Bookings of the window grouped by status and source (the base of every stat card). */
  async countByStatusAndSource(
    scope: { clinicId: string; doctorId?: string },
    window: Window,
  ): Promise<StatusSourceCount[]> {
    const rows = await this.prisma.booking.groupBy({
      by: ['status', 'source'],
      where: {
        clinicId: scope.clinicId,
        ...(scope.doctorId ? { doctorId: scope.doctorId } : {}),
        startsAt: { gte: window.startsAt, lt: window.endsAt },
      },
      _count: { _all: true },
    });
    return rows.map((row) => ({
      status: row.status,
      source: row.source,
      count: row._count._all,
    }));
  }

  /** Non-cancelled bookings per doctor in the window, most first. */
  async countByDoctor(clinicId: string, window: Window) {
    const groups = await this.prisma.booking.groupBy({
      by: ['doctorId'],
      where: {
        clinicId,
        status: { not: 'CANCELLED' },
        startsAt: { gte: window.startsAt, lt: window.endsAt },
      },
      _count: { _all: true },
      orderBy: { _count: { doctorId: 'desc' } },
    });
    if (groups.length === 0) return [];
    const doctors = await this.prisma.doctor.findMany({
      where: { clinicId, id: { in: groups.map((g) => g.doctorId) } },
      select: { id: true, nameEn: true, nameAr: true },
    });
    return groups.flatMap((group) => {
      const doctor = doctors.find((d) => d.id === group.doctorId);
      return doctor ? [{ ...doctor, bookings: group._count._all }] : [];
    });
  }

  /**
   * Non-cancelled bookings per clinic-local calendar day. The day is cut in the database
   * (`AT TIME ZONE`), so a 00:30 Cairo visit counts for its own day even though it is the
   * previous day in UTC.
   */
  async countPerLocalDay(
    clinicId: string,
    window: Window,
    timeZone: string,
  ): Promise<{ date: string; count: number }[]> {
    return this.prisma.$queryRaw<{ date: string; count: number }[]>`
      SELECT to_char(("startsAt" AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD') AS "date",
             count(*)::int AS "count"
      FROM "Booking"
      WHERE "clinicId" = ${clinicId}
        AND "status" <> 'CANCELLED'
        AND "startsAt" >= ${window.startsAt}
        AND "startsAt" < ${window.endsAt}
      GROUP BY 1`;
  }

  /** The day's non-cancelled bookings, earliest first. */
  listToday(clinicId: string, window: Window): Promise<TodayBookingRecord[]> {
    return this.prisma.booking.findMany({
      where: {
        clinicId,
        status: { not: 'CANCELLED' },
        startsAt: { gte: window.startsAt, lt: window.endsAt },
      },
      select: {
        id: true,
        startsAt: true,
        status: true,
        source: true,
        patientName: true,
        patient: { select: { fullName: true } },
        doctor: { select: { id: true, nameEn: true, nameAr: true } },
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
    });
  }

  /**
   * Conversations that had at least one message in the window, grouped by what the patient was
   * after, derived from the tools the assistant ran and the actions it proposed in that window.
   * A chat is counted by its messages, not its creation: one that began on Sunday night and
   * went on past midnight belongs to the new week too. The first matching rule wins:
   * cancel/reschedule, then booking (availability or a booking proposal), then doctor search
   * (which is where fees are read), else everything else (hours, greetings, small talk).
   */
  async countTopics(
    clinicId: string,
    window: Window,
  ): Promise<{ topic: AssistantTopic; conversations: number }[]> {
    return this.prisma.$queryRaw<{ topic: AssistantTopic; conversations: number }[]>`
      SELECT CASE
          WHEN EXISTS (SELECT 1 FROM "AgentToolCall" t
                       WHERE t."conversationId" = c."id"
                         AND t."createdAt" >= ${window.startsAt} AND t."createdAt" < ${window.endsAt}
                         AND t."name" IN ('propose_cancel', 'propose_reschedule'))
            OR EXISTS (SELECT 1 FROM "PendingAgentAction" p
                       WHERE p."conversationId" = c."id"
                         AND p."createdAt" >= ${window.startsAt} AND p."createdAt" < ${window.endsAt}
                         AND p."kind"::text IN ('CANCEL', 'RESCHEDULE'))
            THEN 'reschedule'
          WHEN EXISTS (SELECT 1 FROM "AgentToolCall" t
                       WHERE t."conversationId" = c."id"
                         AND t."createdAt" >= ${window.startsAt} AND t."createdAt" < ${window.endsAt}
                         AND t."name" IN ('get_availability', 'propose_booking'))
            OR EXISTS (SELECT 1 FROM "PendingAgentAction" p
                       WHERE p."conversationId" = c."id"
                         AND p."createdAt" >= ${window.startsAt} AND p."createdAt" < ${window.endsAt}
                         AND p."kind"::text = 'BOOK')
            THEN 'book'
          WHEN EXISTS (SELECT 1 FROM "AgentToolCall" t
                       WHERE t."conversationId" = c."id"
                         AND t."createdAt" >= ${window.startsAt} AND t."createdAt" < ${window.endsAt}
                         AND t."name" = 'search_doctors')
            THEN 'prices'
          ELSE 'other'
        END AS "topic",
        count(*)::int AS "conversations"
      FROM "AgentConversation" c
      WHERE c."clinicId" = ${clinicId}
        AND EXISTS (SELECT 1 FROM "AgentMessage" m
                    WHERE m."conversationId" = c."id"
                      AND m."createdAt" >= ${window.startsAt} AND m."createdAt" < ${window.endsAt})
      GROUP BY 1`;
  }
}
