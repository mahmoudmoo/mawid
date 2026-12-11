'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { ADMIN_DOCTORS_KEY } from '@/lib/doctors/queries';
import {
  CreatedTimeOffSchema,
  TimeOffDaysSchema,
  TimeOffListSchema,
  WorkingHoursSchema,
  type AdminDoctor,
  type CreateTimeOffInput,
  type ReplaceHoursInput,
} from '@mawid/shared';

const base = (doctorId: string) => `/admin/doctors/${encodeURIComponent(doctorId)}`;
const timeOffKey = (doctorId: string) => ['admin', 'doctors', doctorId, 'time-off'] as const;
const daysKey = (doctorId: string) => ['admin', 'doctors', doctorId, 'time-off-days'] as const;

/** Replaces the doctor's whole week; the saved week updates the cached doctor row at once. */
export function useReplaceHours(doctorId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (ranges: ReplaceHoursInput) =>
      WorkingHoursSchema.parse(
        await apiFetch<unknown>(`${base(doctorId)}/hours`, { method: 'PUT', body: ranges }),
      ),
    onSuccess: (workingHours) => {
      queryClient.setQueryData<AdminDoctor[]>(ADMIN_DOCTORS_KEY, (list) =>
        (list ?? []).map((doctor) =>
          doctor.id === doctorId ? { ...doctor, workingHours } : doctor,
        ),
      );
    },
  });
}

export function useTimeOff(doctorId: string) {
  return useQuery({
    queryKey: timeOffKey(doctorId),
    queryFn: async () =>
      TimeOffListSchema.parse(await apiFetch<unknown>(`${base(doctorId)}/time-off`)),
  });
}

/** The days the admin may block, each with the clinic's UTC offset (see the API's `time-off/days`). */
export function useTimeOffDays(doctorId: string) {
  return useQuery({
    queryKey: daysKey(doctorId),
    queryFn: async () =>
      TimeOffDaysSchema.parse(await apiFetch<unknown>(`${base(doctorId)}/time-off/days`)),
    staleTime: 60 * 60 * 1000,
  });
}

export function useCreateTimeOff(doctorId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateTimeOffInput) =>
      CreatedTimeOffSchema.parse(
        await apiFetch<unknown>(`${base(doctorId)}/time-off`, { method: 'POST', body: input }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: timeOffKey(doctorId) }),
  });
}

export function useDeleteTimeOff(doctorId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (timeOffId: string) =>
      apiFetch<undefined>(`${base(doctorId)}/time-off/${encodeURIComponent(timeOffId)}`, {
        method: 'DELETE',
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: timeOffKey(doctorId) }),
  });
}
