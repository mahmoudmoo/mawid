'use client';

import { useTranslations } from 'next-intl';

import { Badge } from '@/components/ui/badge';
import { EmptyState } from '@/components/ui/empty-state';
import { ErrorState } from '@/components/ui/error-state';
import { Skeleton } from '@/components/ui/skeleton';
import { toolCallLine } from '@/lib/chats/format';
import { useConversation } from '@/lib/chats/queries';
import { cn } from '@/lib/utils';
import type { AdminTranscriptItem } from '@mawid/shared';

import { OUTCOME_STATUS } from './outcome';

function Item({ item }: { item: AdminTranscriptItem }) {
  const t = useTranslations('chats');
  if (item.type === 'tool') {
    // Tool lines are code-like and always left-to-right, even in the Arabic dashboard.
    return (
      <p
        dir="ltr"
        data-testid="tool-line"
        className={cn(
          'bg-muted w-fit max-w-full self-start rounded-md px-2 py-1 font-mono text-xs break-words',
          !item.ok && 'text-danger',
        )}
      >
        {toolCallLine(item.name, item.args)}
        {' → '}
        {item.ok ? item.summary : t('toolFailed', { summary: item.summary })}
      </p>
    );
  }
  const fromPatient = item.role === 'user';
  return (
    <p
      // Stored chat text is untrusted: it is only ever rendered as a text node, never as HTML.
      className={cn(
        'max-w-[85%] rounded-2xl px-3 py-2 text-sm break-words whitespace-pre-wrap',
        fromPatient ? 'bg-primary text-primary-foreground self-end' : 'bg-muted self-start',
      )}
    >
      <span className="sr-only">{fromPatient ? t('roleUser') : t('roleAssistant')}: </span>
      {item.content}
    </p>
  );
}

/** The selected conversation: who, how it ended, then every message and tool call in order. */
export function Transcript({ conversationId }: { conversationId: string | undefined }) {
  const t = useTranslations('chats');
  const tc = useTranslations('common');
  const conversation = useConversation(conversationId);

  if (conversationId === undefined) {
    return <EmptyState title={t('selectTitle')} description={t('selectBody')} />;
  }
  if (conversation.isPending) {
    return (
      <div role="status" aria-label={tc('loading')} className="flex flex-col gap-3">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-10 w-2/3 self-end" />
        <Skeleton className="h-10 w-3/4" />
      </div>
    );
  }
  if (conversation.isError) {
    return (
      <ErrorState
        title={t('transcriptError')}
        retryLabel={tc('retry')}
        onRetry={() => void conversation.refetch()}
      />
    );
  }
  const { data } = conversation;
  return (
    <section aria-label={t('transcriptLabel', { name: data.patientName })}>
      <header className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="text-base font-semibold">{data.patientName}</h2>
        <span dir="ltr" className="text-muted-foreground text-xs">
          {data.patientEmailMasked}
        </span>
        <Badge status={OUTCOME_STATUS[data.outcome]}>{t(`outcome.${data.outcome}`)}</Badge>
      </header>
      <div className="flex flex-col gap-2">
        {data.items.map((item) => (
          <Item key={`${item.type}-${item.id}`} item={item} />
        ))}
      </div>
      <p className="text-muted-foreground mt-6 text-xs">{t('auditNote')}</p>
    </section>
  );
}
