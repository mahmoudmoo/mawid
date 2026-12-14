'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch, ApiRequestError } from '@/lib/api/client';
import {
  DemoStatusSchema,
  MeSchema,
  WebSessionSchema,
  type DemoSignInInput,
  type GoogleSignInInput,
  type LoginInput,
  type Me,
} from '@mawid/shared';

export const ME_KEY = ['me'] as const;

/**
 * The signed-in user, `null` when nobody is signed in (401 after a failed refresh), an error for
 * anything else (network, 5xx) so the UI can offer a retry instead of bouncing to the login page.
 */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: async (): Promise<Me | null> => {
      try {
        return MeSchema.parse(await apiFetch<unknown>('/me'));
      } catch (error) {
        if (error instanceof ApiRequestError && error.status === 401) return null;
        throw error;
      }
    },
    staleTime: 60_000,
    retry: false,
  });
}

export function useLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: LoginInput): Promise<Me> =>
      WebSessionSchema.parse(
        await apiFetch<unknown>('/auth/login', { method: 'POST', body: input }),
      ).user,
    onSuccess: (user) => {
      queryClient.setQueryData(ME_KEY, user);
    },
  });
}

/** `POST /auth/google` in cookie mode: the API verifies the Google ID token and sets the session. */
export function useGoogleLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: GoogleSignInInput): Promise<Me> =>
      WebSessionSchema.parse(
        await apiFetch<unknown>('/auth/google', { method: 'POST', body: input }),
      ).user,
    onSuccess: (user) => {
      queryClient.setQueryData(ME_KEY, user);
    },
  });
}

/**
 * Whether the API runs in demo mode (`GET /auth/demo` is 200; it is a 404 everywhere else, which
 * is the normal answer, so it is `false` rather than an error). While unknown, no demo button shows.
 */
export function useDemoMode() {
  return useQuery({
    queryKey: ['demo-mode'],
    queryFn: async (): Promise<boolean> => {
      try {
        DemoStatusSchema.parse(await apiFetch<unknown>('/auth/demo'));
        return true;
      } catch {
        return false;
      }
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
}

/** `POST /auth/demo`: sign in to the seeded demo account of a role (demo mode only). */
export function useDemoLogin() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: DemoSignInInput): Promise<Me> =>
      WebSessionSchema.parse(await apiFetch<unknown>('/auth/demo', { method: 'POST', body: input }))
        .user,
    onSuccess: (user) => {
      queryClient.setQueryData(ME_KEY, user);
    },
  });
}

/** Revokes the session on the server; the local session is dropped even if that call fails. */
export function useLogout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiFetch<undefined>('/auth/logout', { method: 'POST' }),
    onSettled: () => {
      queryClient.clear();
      queryClient.setQueryData(ME_KEY, null);
    },
  });
}
