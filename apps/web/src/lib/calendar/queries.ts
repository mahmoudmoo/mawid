'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import {
  BookingResponseSchema,
  CalendarDaySchema,
  StaffBookingResponseSchema,
  type AdminCreateBookingInput,
} from '@mawid/shared';

/** How often the open calendar re-reads the day: bookings from the app and the assistant appear by themselves. */
export const CALENDAR_REFETCH_MS = 30_000;

const calendarKey = (date: string | null) => ['admin', 'calendar', date ?? 'today'] as const;
const ALL_CALENDARS = ['admin', 'calendar'] as const;

/**
 * One clinic-local day of the whole clinic. `date = null` asks for "today", which the API
 * resolves in the clinic's time zone (the browser's zone must never decide what "today" is).
 * Refetches every 30 s and when the tab regains focus, so two receptionists stay in sync.
 */
export function useCalendarDay(date: string | null) {
  return useQuery({
    queryKey: calendarKey(date),
    queryFn: async () =>
      CalendarDaySchema.parse(
        await apiFetch<unknown>(
          date === null ? '/admin/calendar' : `/admin/calendar?date=${encodeURIComponent(date)}`,
        ),
      ),
    refetchInterval: CALENDAR_REFETCH_MS,
    refetchOnWindowFocus: true,
  });
}

/** Books a slot for a caller on the phone; the day is re-read afterwards (also after SLOT_TAKEN). */
export function useCreatePhoneBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: AdminCreateBookingInput) =>
      StaffBookingResponseSchema.parse(
        await apiFetch<unknown>('/admin/bookings', { method: 'POST', body: input }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ALL_CALENDARS }),
  });
}

/** Cancels any booking (admins may at any time); the freed cell shows on the next read. */
export function useCancelBooking() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (bookingId: string) =>
      BookingResponseSchema.parse(
        await apiFetch<unknown>(`/bookings/${encodeURIComponent(bookingId)}/cancel`, {
          method: 'POST',
        }),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ALL_CALENDARS }),
  });
}
