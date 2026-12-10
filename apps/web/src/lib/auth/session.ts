'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { apiFetch, ApiRequestError } from '@/lib/api/client';
import {
  MeSchema,
  WebSessionSchema,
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
