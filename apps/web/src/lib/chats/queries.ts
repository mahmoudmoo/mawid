'use client';

import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import {
  AdminConversationDetailSchema,
  AdminConversationListSchema,
  type AgentOutcome,
} from '@mawid/shared';

export const CONVERSATIONS_KEY = ['admin', 'agent', 'conversations'] as const;

/** The clinic's assistant conversations, newest first; `fetchNextPage` follows the API cursor. */
export function useConversations(outcome: AgentOutcome | undefined) {
  return useInfiniteQuery({
    queryKey: [...CONVERSATIONS_KEY, 'list', outcome ?? 'all'],
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams();
      if (outcome !== undefined) params.set('outcome', outcome);
      if (pageParam !== undefined) params.set('cursor', pageParam);
      const query = params.toString();
      return AdminConversationListSchema.parse(
        await apiFetch<unknown>(`/admin/agent/conversations${query ? `?${query}` : ''}`),
      );
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** One conversation's transcript; disabled until a conversation is selected. */
export function useConversation(id: string | undefined) {
  return useQuery({
    queryKey: [...CONVERSATIONS_KEY, 'detail', id],
    enabled: id !== undefined,
    queryFn: async () =>
      AdminConversationDetailSchema.parse(
        await apiFetch<unknown>(`/admin/agent/conversations/${encodeURIComponent(id ?? '')}`),
      ),
  });
}
