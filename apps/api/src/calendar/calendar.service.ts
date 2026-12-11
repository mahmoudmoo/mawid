import { Injectable, NotFoundException } from '@nestjs/common';

import { type CalendarDay, type CalendarSlot, ErrorCode } from '@mawid/shared';

import { requireClinicId } from '../auth/clinic-scope';
import { computeDay, loadWindow, type Interval } from '../availability/availability.engine';
import { BookingsService } from '../bookings/bookings.service';
import { Clock } from '../common/time/clock';
import { type LocalDate, toZonedParts } from '../common/time/zoned-time';
import { CalendarRepository, type TimeOffRecord } from './calendar.repository';

import type { AuthPrincipal } from '../auth/principal';

function parseLocalDate(value: string): LocalDate {
  const [year, month, day] = value.split('-').map(Number);
  return { year: year ?? 0, month: month ?? 0, day: day ?? 0 };
}

/** "Now" for the engine: early enough that no slot is dropped as already started or too soon. */
const EPOCH = new Date(0);

const overlaps = (startMs: number, endMs: number, block: Interval) =>
  block.startsAt.getTime() < endMs && block.endsAt.getTime() > startMs;

/**
 * The reception's day view: one column per doctor accepting bookings, every slot of the day with
 * what is in it (free, a booking, time off) so the dashboard needs a single request.
 *
 * Why not the public availability answer: that one leaves out time off and already-started
 * slots, and only says "taken" without saying by whom. The grid is laid with the same engine
 * (so a cell exists exactly where a booking could be made) but is given no bookings, no time
 * off and no lead time; this service then overlays them, so past visits and time off stay
 * visible. The clinic comes from the token only: another clinic's doctors are simply absent.
 */
@Injectable()
export class CalendarService {
  constructor(
    private readonly repo: CalendarRepository,
    private readonly bookings: BookingsService,
    private readonly clock: Clock,
  ) {}

  /** @throws NotFoundException when the admin's clinic no longer exists. */
  async day(principal: AuthPrincipal, query: { date?: string | undefined }): Promise<CalendarDay> {
    const clinicId = requireClinicId(principal);
    const timeZone = await this.repo.clinicTimeZone(clinicId);
    if (!timeZone) {
      throw new NotFoundException({ code: ErrorCode.NOT_FOUND, message: 'Clinic not found' });
    }
    const now = this.clock.now();
    const parts = toZonedParts(now, timeZone);
    const date: LocalDate = query.date
      ? parseLocalDate(query.date)
      : { year: parts.year, month: parts.month, day: parts.day };

    const doctors = await this.repo.listColumns(clinicId);
    const [timeOff, { bookings }] = await Promise.all([
      this.repo.listTimeOff(
        doctors.map((doctor) => doctor.id),
        loadWindow(date, 1),
      ),
      this.bookings.listForClinic(principal, query),
    ]);

    return {
      date: engineDate(date),
      timeZone,
      doctors: doctors.map((doctor) => {
        const own = timeOff.filter((block) => block.doctorId === doctor.id);
        const mine = bookings.filter((booking) => booking.doctor.id === doctor.id);
        const day = computeDay(
          {
            timeZone,
            visitMinutes: doctor.visitMinutes,
            hours: doctor.hours,
            timeOff: [],
            bookings: [],
          },
          date,
          EPOCH,
          0,
        );
        const slots = day.slots.map((slot): CalendarSlot => {
          const [start, end] = [slot.startsAt.getTime(), slot.endsAt.getTime()];
          const past = start < now.getTime();
          const booking =
            mine.find(
              (b) => new Date(b.startsAt).getTime() < end && new Date(b.endsAt).getTime() > start,
            ) ?? null;
          if (booking) {
            return { ...base(slot), state: 'BOOKED', past, booking, timeOffReason: null };
          }
          const block = own.find((b) => overlaps(start, end, b));
          if (block) return timeOffSlot(slot, past, block);
          return { ...base(slot), state: 'FREE', past, booking: null, timeOffReason: null };
        });
        return {
          id: doctor.id,
          nameEn: doctor.nameEn,
          nameAr: doctor.nameAr,
          specialty: doctor.specialty,
          visitMinutes: doctor.visitMinutes,
          slots,
        };
      }),
    };
  }
}

const two = (n: number) => String(n).padStart(2, '0');
const engineDate = (d: LocalDate) =>
  `${String(d.year).padStart(4, '0')}-${two(d.month)}-${two(d.day)}`;

function base(slot: { startsAtIso: string; endsAtIso: string }) {
  return { startsAt: slot.startsAtIso, endsAt: slot.endsAtIso };
}

function timeOffSlot(
  slot: { startsAtIso: string; endsAtIso: string },
  past: boolean,
  block: TimeOffRecord,
): CalendarSlot {
  return {
    ...base(slot),
    state: 'TIME_OFF',
    past,
    booking: null,
    timeOffReason: block.reason,
  };
}
