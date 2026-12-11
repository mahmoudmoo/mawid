'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import {
  AdminDoctorListSchema,
  AdminDoctorSchema,
  SpecialtyListSchema,
  type AdminDoctor,
  type CreateDoctorInput,
  type LinkUserInput,
  type UpdateDoctorInput,
} from '@mawid/shared';

export const ADMIN_DOCTORS_KEY = ['admin', 'doctors'] as const;
export const SPECIALTIES_KEY = ['specialties'] as const;

/** Every doctor of the admin's clinic (the API scopes it by the session). */
export function useAdminDoctors() {
  return useQuery({
    queryKey: ADMIN_DOCTORS_KEY,
    queryFn: async () => AdminDoctorListSchema.parse(await apiFetch<unknown>('/admin/doctors')),
  });
}

/** Reference data: changes rarely, so it is cached for the whole session. */
export function useSpecialties() {
  return useQuery({
    queryKey: SPECIALTIES_KEY,
    queryFn: async () => SpecialtyListSchema.parse(await apiFetch<unknown>('/specialties')),
    staleTime: Infinity,
  });
}

export function useCreateDoctor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateDoctorInput) =>
      AdminDoctorSchema.parse(
        await apiFetch<unknown>('/admin/doctors', { method: 'POST', body: input }),
      ),
    onSuccess: (doctor) => {
      queryClient.setQueryData<AdminDoctor[]>(ADMIN_DOCTORS_KEY, (current) => [
        ...(current ?? []),
        doctor,
      ]);
    },
  });
}

interface UpdateVariables {
  id: string;
  changes: UpdateDoctorInput;
}

async function patchDoctor({ id, changes }: UpdateVariables): Promise<AdminDoctor> {
  return AdminDoctorSchema.parse(
    await apiFetch<unknown>(`/admin/doctors/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: changes,
    }),
  );
}

function replaceDoctor(list: AdminDoctor[] | undefined, doctor: AdminDoctor): AdminDoctor[] {
  return (list ?? []).map((item) => (item.id === doctor.id ? doctor : item));
}

/** Edits a doctor; the server's answer replaces the cached row. */
export function useUpdateDoctor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: patchDoctor,
    onSuccess: (doctor) => {
      queryClient.setQueryData<AdminDoctor[]>(ADMIN_DOCTORS_KEY, (list) =>
        replaceDoctor(list, doctor),
      );
    },
  });
}

/**
 * Flips `acceptingBookings` optimistically: the switch moves at once and rolls back to the
 * previous list if the server refuses, so the UI never claims a state the clinic does not have.
 */
export function useToggleAccepting() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, accepting }: { id: string; accepting: boolean }) =>
      patchDoctor({ id, changes: { acceptingBookings: accepting } }),
    onMutate: async ({ id, accepting }) => {
      await queryClient.cancelQueries({ queryKey: ADMIN_DOCTORS_KEY });
      const previous = queryClient.getQueryData<AdminDoctor[]>(ADMIN_DOCTORS_KEY);
      queryClient.setQueryData<AdminDoctor[]>(ADMIN_DOCTORS_KEY, (list) =>
        (list ?? []).map((item) =>
          item.id === id ? { ...item, acceptingBookings: accepting } : item,
        ),
      );
      return { previous };
    },
    onError: (_error, _variables, context) => {
      queryClient.setQueryData(ADMIN_DOCTORS_KEY, context?.previous);
    },
    onSuccess: (doctor) => {
      queryClient.setQueryData<AdminDoctor[]>(ADMIN_DOCTORS_KEY, (list) =>
        replaceDoctor(list, doctor),
      );
    },
  });
}

export function useLinkUser() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: LinkUserInput }) =>
      AdminDoctorSchema.parse(
        await apiFetch<unknown>(`/admin/doctors/${encodeURIComponent(id)}/link-user`, {
          method: 'POST',
          body: input,
        }),
      ),
    onSuccess: (doctor) => {
      queryClient.setQueryData<AdminDoctor[]>(ADMIN_DOCTORS_KEY, (list) =>
        replaceDoctor(list, doctor),
      );
    },
  });
}
