'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chips } from '@/components/ui/chips';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { relativeTime } from '@/lib/chats/format';
import { useConversations } from '@/lib/chats/queries';
import { cn } from '@/lib/utils';
import { AgentOutcomeSchema, type AgentOutcome } from '@mawid/shared';

import { OUTCOME_STATUS } from './outcome';
import { Transcript } from './transcript';

type Filter = 'all' | AgentOutcome;
const FILTERS: readonly Filter[] = ['all', ...AgentOutcomeSchema.options];

/**
 * Assistant chats audit log: the clinic's conversations (filterable by outcome) beside the
 * transcript of the selected one, with every tool call. The API scopes it to the admin's clinic.
 */
export function ChatsPage() {
  const t = useTranslations('chats');
  const tp = useTranslations('dashboard.pages.chats');
  const tc = useTranslations('common');
  const locale = useLocale();
  const [filter, setFilter] = useState<Filter>('all');
  const [picked, setPicked] = useState<string | undefined>();
  const conversations = useConversations(filter === 'all' ? undefined : filter);

  const rows = conversations.data?.pages.flatMap((page) => page.conversations) ?? [];
  // Until the admin picks one, the newest conversation is open (and so is the next filter's).
  const selectedId = rows.some((row) => row.id === picked) ? picked : rows[0]?.id;
  const now = new Date();

  function renderList() {
    if (conversations.isPending) {
      return (
        <div role="status" aria-label={tc('loading')} className="flex flex-col gap-3">
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
          <Skeleton className="h-16 w-full" />
        </div>
      );
    }
    if (conversations.isError) {
      return (
        <ErrorState
          title={t('loadError')}
          retryLabel={tc('retry')}
          onRetry={() => void conversations.refetch()}
        />
      );
    }
    if (rows.length === 0) {
      return (
        <EmptyState
          title={filter === 'all' ? t('empty.title') : t('emptyFiltered.title')}
          description={filter === 'all' ? t('empty.body') : t('emptyFiltered.body')}
        />
      );
    }
    return (
      <>
        <ul aria-label={t('listLabel')} className="flex flex-col gap-1">
          {rows.map((row) => {
            const active = row.id === selectedId;
            return (
              <li key={row.id}>
                <button
                  type="button"
                  aria-current={active ? 'true' : undefined}
                  onClick={() => {
                    setPicked(row.id);
                  }}
                  className={cn(
                    'focus-visible:ring-ring flex w-full flex-col gap-1 rounded-md border px-3 py-2 text-start focus-visible:ring-2 focus-visible:outline-none',
                    active ? 'border-primary bg-primary-soft' : 'hover:bg-muted border-transparent',
                  )}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-semibold">{row.patientName}</span>
                    <time
                      dateTime={row.lastMessageAt}
                      className="text-muted-foreground shrink-0 text-xs"
                    >
                      {relativeTime(row.lastMessageAt, now, locale)}
                    </time>
                  </span>
                  <span className="text-muted-foreground line-clamp-2 text-xs break-words">
                    {row.lastMessage}
                  </span>
                  <Badge status={OUTCOME_STATUS[row.outcome]} className="self-start">
                    {t(`outcome.${row.outcome}`)}
                  </Badge>
                </button>
              </li>
            );
          })}
        </ul>
        {conversations.hasNextPage ? (
          <Button
            variant="ghost"
            className="mt-2 w-full"
            disabled={conversations.isFetchingNextPage}
            onClick={() => void conversations.fetchNextPage()}
          >
            {t('loadMore')}
          </Button>
        ) : null}
      </>
    );
  }

  return (
    <main>
      <h1 className="text-2xl font-bold">{tp('title')}</h1>
      <p className="text-muted-foreground mt-1 mb-4 text-sm">{t('subtitle')}</p>
      <div className="mb-4">
        <Chips
          label={t('filterLabel')}
          value={filter}
          onChange={setFilter}
          options={FILTERS.map((value) => ({
            value,
            label: value === 'all' ? t('filterAll') : t(`outcome.${value}`),
          }))}
        />
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(16rem,22rem)_1fr]">
        <Card className="p-2">{renderList()}</Card>
        <Card className="p-4">
          <Transcript conversationId={selectedId} />
        </Card>
      </div>
    </main>
  );
}
