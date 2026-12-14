import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { percentLabel } from '@/lib/overview/format';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';
import type { Overview } from '@mawid/shared';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { OverviewPage } from './overview-page';

const api = (path: string) => `${globalThis.location.origin}/api${path}`;

const week: Overview = {
  week: '2026-W50',
  weekStart: '2026-12-07',
  weekEnd: '2026-12-13',
  today: '2026-12-09',
  timeZone: 'Africa/Cairo',
  bookings: { total: 112, previous: 98, changePct: 14 },
  assistant: { count: 43, sharePct: 38 },
  noShow: { ratePct: 4.2, previousRatePct: 6.1 },
  topDoctor: { id: 'd1', nameEn: 'Dr. Sara Nabil', nameAr: 'د. سارة نبيل', bookings: 27 },
  perDay: [
    { date: '2026-12-07', count: 18 },
    { date: '2026-12-08', count: 13 },
    { date: '2026-12-09', count: 24 },
    { date: '2026-12-10', count: 14 },
    { date: '2026-12-11', count: 0 },
    { date: '2026-12-12', count: 20 },
    { date: '2026-12-13', count: 23 },
  ],
  todayBookings: [
    {
      id: 'b1',
      startsAt: '2026-12-09T16:00:00+02:00',
      patientName: 'Youssef Ali',
      doctor: { id: 'd2', nameEn: 'Dr. Ahmed Samir', nameAr: 'د. أحمد سمير' },
      source: 'APP',
      status: 'ATTENDED',
    },
    {
      id: 'b2',
      startsAt: '2026-12-09T17:00:00+02:00',
      patientName: '<b>Ziad</b> Kamal',
      doctor: { id: 'd3', nameEn: 'Dr. Omar Fathy', nameAr: 'د. عمر فتحي' },
      source: 'PHONE',
      status: 'NO_SHOW',
    },
    {
      id: 'b3',
      startsAt: '2026-12-09T17:30:00+02:00',
      patientName: 'Mariam Tarek',
      doctor: { id: 'd2', nameEn: 'Dr. Ahmed Samir', nameAr: 'د. أحمد سمير' },
      source: 'AGENT',
      status: 'CONFIRMED',
    },
  ],
  topics: [
    { topic: 'book', conversations: 54, sharePct: 54 },
    { topic: 'prices', conversations: 21, sharePct: 21 },
    { topic: 'reschedule', conversations: 17, sharePct: 17 },
    { topic: 'other', conversations: 8, sharePct: 8 },
  ],
  conversations: 100,
};

const empty: Overview = {
  ...week,
  bookings: { total: 0, previous: 0, changePct: null },
  assistant: { count: 0, sharePct: null },
  noShow: { ratePct: null, previousRatePct: null },
  topDoctor: null,
  perDay: week.perDay.map((day) => ({ ...day, count: 0 })),
  todayBookings: [],
  topics: week.topics.map((topic) => ({ ...topic, conversations: 0, sharePct: 0 })),
  conversations: 0,
};

const serve = (body: Overview) => {
  server.use(http.get(api('/admin/stats/overview'), () => HttpResponse.json(body)));
};

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('OverviewPage (%s)', (locale, messages) => {
  const m = messages.overview;
  const render = () => renderWithIntl(<OverviewPage />, locale);

  it('shows the stat cards, today table, chart and topics', async () => {
    serve(week);
    render();

    expect(await screen.findByText('112')).toBeInTheDocument();
    expect(screen.getByText(percentLabel(38, locale))).toBeInTheDocument();
    expect(screen.getByText(percentLabel(4.2, locale))).toBeInTheDocument();
    expect(
      screen.getByText(m.stats.changeUp.replace('{pct}', '14'), { exact: false }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(m.stats.noShowDown.replace('{pct}', percentLabel(6.1, locale)), {
        exact: false,
      }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(locale === 'ar' ? 'د. سارة نبيل' : 'Dr. Sara Nabil').length,
    ).toBeGreaterThan(0);

    const table = screen.getByRole('region', { name: m.today.tableLabel });
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(4);
    const [, appRow, noShowRow] = rows as [HTMLElement, HTMLElement, HTMLElement, HTMLElement];
    expect(within(appRow).getByText(m.source.APP)).toBeInTheDocument();
    expect(within(noShowRow).getByText(m.status.NO_SHOW)).toBeInTheDocument();
    // Patient names are data, never markup.
    expect(within(noShowRow).getByText('<b>Ziad</b> Kamal')).toBeInTheDocument();
    expect(table.querySelector('b')).toBeNull();

    const topics = screen.getByRole('list', { name: m.topics.listLabel });
    expect(within(topics).getAllByRole('listitem')).toHaveLength(4);
    expect(within(topics).getByText(m.topics.book)).toBeInTheDocument();
  });

  it('draws an accessible chart with every value and the busiest day highlighted', async () => {
    serve(week);
    render();
    const chart = await screen.findByRole('img', { name: /24/ });
    const label = chart.getAttribute('aria-label') ?? '';
    for (const value of ['18', '13', '24', '14', '0', '20', '23']) expect(label).toContain(value);
    const bars = within(chart).getAllByTestId('bar');
    expect(bars).toHaveLength(7);
    expect(bars.filter((bar) => bar.dataset.peak === 'true')).toEqual([bars[2]]);
  });

  it('shows empty states for a week and a day without bookings or conversations', async () => {
    serve(empty);
    render();
    expect(await screen.findByText(m.today.emptyTitle)).toBeInTheDocument();
    expect(screen.getByText(m.chart.emptyTitle)).toBeInTheDocument();
    expect(screen.getByText(m.topics.emptyTitle)).toBeInTheDocument();
    expect(screen.getByText(m.stats.none)).toBeInTheDocument();
    expect(screen.getByText(m.stats.changeNone)).toBeInTheDocument();
    expect(screen.getByText(m.stats.noShowNone)).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows loading skeletons first', () => {
    server.use(http.get(api('/admin/stats/overview'), () => new Promise<never>(() => undefined)));
    render();
    expect(screen.getByRole('status', { name: messages.common.loading })).toBeInTheDocument();
  });

  it('offers a retry when the overview fails to load', async () => {
    server.use(
      http.get(api('/admin/stats/overview'), () => new HttpResponse(null, { status: 500 })),
    );
    render();
    expect(await screen.findByText(m.loadError)).toBeInTheDocument();

    serve(week);
    await userEvent.click(screen.getByRole('button', { name: messages.common.retry }));
    expect(await screen.findByText('112')).toBeInTheDocument();
  });

  it.each([
    ['fell', { ...week.bookings, changePct: -8 }, { ratePct: 6.1, previousRatePct: 4.2 }],
    ['flat', { ...week.bookings, changePct: 0 }, { ratePct: 4.2, previousRatePct: 4.2 }],
  ] as const)('words a week that %s', async (_name, bookings, noShow) => {
    serve({ ...week, bookings, noShow });
    render();
    await screen.findByText('112');
    if (bookings.changePct === 0) {
      expect(screen.getAllByText(m.stats.changeSame)).not.toHaveLength(0);
    } else {
      expect(
        screen.getByText(m.stats.changeDown.replace('{pct}', '-8'), { exact: false }),
      ).toBeInTheDocument();
      expect(
        screen.getByText(m.stats.noShowUp.replace('{pct}', percentLabel(4.2, locale)), {
          exact: false,
        }),
      ).toBeInTheDocument();
    }
  });
});
