'use client';

import { useQuery } from '@tanstack/react-query';

import { apiFetch } from '@/lib/api/client';
import { OverviewSchema } from '@mawid/shared';

export const OVERVIEW_KEY = ['admin', 'stats', 'overview'] as const;

/** The clinic's current-week overview. The API caches it for 60 s, so refetching is cheap. */
export function useOverview() {
  return useQuery({
    queryKey: OVERVIEW_KEY,
    queryFn: async () => OverviewSchema.parse(await apiFetch<unknown>('/admin/stats/overview')),
  });
}
