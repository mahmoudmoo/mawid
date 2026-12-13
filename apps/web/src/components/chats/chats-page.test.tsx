import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';
import type { AdminConversationDetail, AdminConversationSummary } from '@mawid/shared';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { ChatsPage } from './chats-page';

const api = (path: string) => `${globalThis.location.origin}/api${path}`;
const recent = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();

const mariam: AdminConversationSummary = {
  id: 'cv1',
  patientName: 'Mariam Tarek',
  outcome: 'booked',
  lastMessage: 'Done — booking MW-2039 is confirmed.',
  lastMessageAt: recent(12),
};
const hassan: AdminConversationSummary = {
  id: 'cv2',
  patientName: 'Hassan Mahmoud',
  outcome: 'cancelled',
  lastMessage: 'Cancelled. The slot is free again.',
  lastMessageAt: recent(60),
};

const hostile = '<img src=x onerror="window.__pwned=1"> <b>bold</b>';
const transcript: AdminConversationDetail = {
  id: 'cv1',
  patientName: 'Mariam Tarek',
  patientEmailMasked: 'm***@mawid.example',
  outcome: 'booked',
  items: [
    { type: 'message', id: 'm1', role: 'user', content: hostile, createdAt: recent(20) },
    {
      type: 'tool',
      id: 't1',
      name: 'search_doctors',
      args: { specialty: 'dent' },
      ok: true,
      summary: '2 doctors found',
      latencyMs: 12,
      createdAt: recent(19),
    },
    {
      type: 'tool',
      id: 't2',
      name: 'propose_booking',
      args: { doctorId: 'd1' },
      ok: false,
      summary: 'Slot taken',
      latencyMs: 9,
      createdAt: recent(18),
    },
    { type: 'message', id: 'm2', role: 'assistant', content: 'Which one?', createdAt: recent(17) },
  ],
};

function backend(list: AdminConversationSummary[] = [mariam, hassan], seen: string[] = []) {
  server.use(
    http.get(api('/admin/agent/conversations'), ({ request }) => {
      seen.push(new URL(request.url).search);
      return HttpResponse.json({ conversations: list, nextCursor: null });
    }),
    http.get(api('/admin/agent/conversations/:id'), ({ params }) =>
      HttpResponse.json({
        ...transcript,
        id: params.id,
        patientName: list.find((c) => c.id === params.id)?.patientName ?? 'X',
      }),
    ),
  );
}

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('ChatsPage (%s)', (locale, messages) => {
  const m = messages.chats;
  const render = () => renderWithIntl(<ChatsPage />, locale);

  it('shows loading, then the list with outcome pills, and opens the newest transcript', async () => {
    backend();
    render();
    expect(screen.getByRole('status', { name: messages.common.loading })).toBeInTheDocument();

    const list = await screen.findByRole('list', { name: m.listLabel });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    const [first, second] = items as [HTMLElement, HTMLElement];
    expect(within(first).getByText('Mariam Tarek')).toBeInTheDocument();
    expect(within(first).getByText(m.outcome.booked)).toBeInTheDocument();
    expect(within(second).getByText(m.outcome.cancelled)).toBeInTheDocument();

    // The newest conversation is open: its transcript and the audit note are on the page.
    expect(await screen.findByText('Which one?')).toBeInTheDocument();
    expect(screen.getByText(m.auditNote)).toBeInTheDocument();
    expect(screen.getByText('m***@mawid.example')).toHaveAttribute('dir', 'ltr');
  });

  it('renders tool lines left-to-right in monospace, marking failures', async () => {
    backend();
    render();
    const lines = await screen.findAllByTestId('tool-line');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toHaveAttribute('dir', 'ltr');
    expect(lines[0]).toHaveClass('font-mono');
    expect(lines[0]).toHaveTextContent('search_doctors(specialty: "dent") → 2 doctors found');
    expect(lines[1]).toHaveTextContent(
      `propose_booking(doctorId: "d1") → ${m.toolFailed.replace('{summary}', 'Slot taken')}`,
    );
  });

  it('shows stored chat text as plain text, never as markup', async () => {
    backend();
    const { container } = render();
    expect(await screen.findByText(hostile, { exact: false })).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });

  it('opens another conversation when picked', async () => {
    backend();
    render();
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: /Hassan Mahmoud/ }));
    expect(
      await screen.findByRole('region', {
        name: m.transcriptLabel.replace('{name}', 'Hassan Mahmoud'),
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Hassan Mahmoud/ })).toHaveAttribute(
      'aria-current',
      'true',
    );
  });

  it('filters by outcome through the API', async () => {
    const seen: string[] = [];
    backend([mariam, hassan], seen);
    render();
    const user = userEvent.setup();
    await screen.findByRole('list', { name: m.listLabel });
    const group = screen.getByRole('group', { name: m.filterLabel });
    expect(within(group).getByRole('button', { name: m.filterAll })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await user.click(within(group).getByRole('button', { name: m.outcome.cancelled }));
    await waitFor(() => {
      expect(seen).toContain('?outcome=cancelled');
    });
    expect(within(group).getByRole('button', { name: m.outcome.cancelled })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('shows an empty state, and a filter-specific one', async () => {
    backend([]);
    render();
    expect(await screen.findByText(m.empty.title)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: m.outcome.booked }));
    expect(await screen.findByText(m.emptyFiltered.title)).toBeInTheDocument();
    expect(screen.getByText(m.selectTitle)).toBeInTheDocument();
  });

  it('shows an error with retry when the list fails', async () => {
    server.use(
      http.get(api('/admin/agent/conversations'), () =>
        HttpResponse.json(
          { error: { code: 'INTERNAL', message: 'x', requestId: 'r' } },
          { status: 500 },
        ),
      ),
    );
    render();
    expect(await screen.findByText(m.loadError)).toBeInTheDocument();
    backend();
    await userEvent.setup().click(screen.getByRole('button', { name: messages.common.retry }));
    expect(await screen.findByRole('list', { name: m.listLabel })).toBeInTheDocument();
  });

  it('shows an error in the transcript panel when the conversation fails', async () => {
    backend();
    server.use(
      http.get(api('/admin/agent/conversations/:id'), () =>
        HttpResponse.json(
          { error: { code: 'NOT_FOUND', message: 'x', requestId: 'r' } },
          { status: 404 },
        ),
      ),
    );
    render();
    expect(await screen.findByText(m.transcriptError)).toBeInTheDocument();
  });

  it('loads the next page with the API cursor', async () => {
    const seen: string[] = [];
    server.use(
      http.get(api('/admin/agent/conversations'), ({ request }) => {
        const search = new URL(request.url).search;
        seen.push(search);
        return search.includes('cursor=next1')
          ? HttpResponse.json({ conversations: [hassan], nextCursor: null })
          : HttpResponse.json({ conversations: [mariam], nextCursor: 'next1' });
      }),
      http.get(api('/admin/agent/conversations/:id'), () => HttpResponse.json(transcript)),
    );
    render();
    const user = userEvent.setup();
    await screen.findByRole('button', { name: /Mariam Tarek/ });
    await user.click(screen.getByRole('button', { name: m.loadMore }));
    expect(await screen.findByRole('button', { name: /Hassan Mahmoud/ })).toBeInTheDocument();
    expect(seen).toContain('?cursor=next1');
    expect(screen.queryByRole('button', { name: m.loadMore })).toBeNull();
  });
});
