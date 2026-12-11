import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';
import type { AdminDoctor, TimeOff } from '@mawid/shared';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { DoctorsPage } from '../doctors/doctors-page';

const api = (path: string) => `${globalThis.location.origin}/api${path}`;

const doctor: AdminDoctor = {
  id: 'd1',
  nameEn: 'Dr. Ahmed Samir',
  nameAr: 'د. أحمد سمير',
  specialty: { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' },
  bioEn: '',
  bioAr: '',
  feeEgp: 300,
  visitMinutes: 30,
  ratingAvg: 0,
  ratingCount: 0,
  acceptingBookings: true,
  linkedUser: null,
  workingHours: [{ weekday: 0, start: '16:00', end: '20:00' }],
};

const days = {
  timeZone: 'Africa/Cairo',
  days: [
    { date: '2026-12-12', weekday: 6, offset: '+02:00', open: false },
    { date: '2026-12-13', weekday: 0, offset: '+02:00', open: true },
  ],
};

const block: TimeOff = {
  id: 't1',
  startsAt: '2026-12-13T16:00:00+02:00',
  endsAt: '2026-12-13T18:00:00+02:00',
  reason: 'Conference',
};

function backend(options: { timeOff?: TimeOff[] } = {}) {
  let current = options.timeOff ?? [];
  const calls = { put: undefined as unknown, post: undefined as unknown, deleted: [] as string[] };
  server.use(
    http.get(api('/admin/doctors'), () => HttpResponse.json([doctor])),
    http.get(api('/specialties'), () => HttpResponse.json([doctor.specialty])),
    http.get(api('/admin/doctors/d1/time-off'), () => HttpResponse.json(current)),
    http.get(api('/admin/doctors/d1/time-off/days'), () => HttpResponse.json(days)),
    http.put(api('/admin/doctors/d1/hours'), async ({ request }) => {
      calls.put = await request.json();
      return HttpResponse.json(calls.put as object);
    }),
    http.post(api('/admin/doctors/d1/time-off'), async ({ request }) => {
      calls.post = await request.json();
      const body = calls.post as { startsAt: string; endsAt: string; reason?: string };
      current = [...current, { id: 't9', reason: null, ...body }];
      return HttpResponse.json(
        {
          ...current[current.length - 1],
          affectedBookings: [
            { id: 'b1', code: 'MW-1', startsAt: body.startsAt, endsAt: body.endsAt },
          ],
        },
        { status: 201 },
      );
    }),
    http.delete(api('/admin/doctors/d1/time-off/:id'), ({ params }) => {
      calls.deleted.push(String(params.id));
      current = current.filter((item) => item.id !== params.id);
      return new HttpResponse(null, { status: 204 });
    }),
  );
  return calls;
}

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('Schedule drawer (%s)', (locale, messages) => {
  const m = messages.schedule;
  const name = locale === 'ar' ? doctor.nameAr : doctor.nameEn;
  const dayName = (weekday: number) =>
    new Intl.DateTimeFormat(`${locale}-u-nu-latn`, { weekday: 'long', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2024, 0, 7 + weekday)),
    );

  async function open() {
    renderWithIntl(<DoctorsPage />, locale, { toasts: true });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', { name: m.openLabel.replace('{name}', name) }),
    );
    return { user, drawer: await screen.findByRole('dialog') };
  }

  it('shows the saved hours and closed days', async () => {
    backend();
    const { drawer } = await open();
    expect(within(drawer).getByRole('heading', { name: m.hours.title })).toBeInTheDocument();
    const sunday = within(drawer).getByLabelText(m.hours.fromLabel.replace('{day}', dayName(0)));
    expect(sunday).toHaveValue('16:00');
    expect(within(drawer).getAllByText(m.hours.closed)).toHaveLength(6);
  });

  it('saves the edited week with 24-hour values the API expects', async () => {
    const calls = backend();
    const { user, drawer } = await open();

    await user.click(
      within(drawer).getByRole('button', { name: m.hours.addLabel.replace('{day}', dayName(2)) }),
    );
    await user.selectOptions(
      within(drawer).getByLabelText(m.hours.fromLabel.replace('{day}', dayName(2))),
      '10:15',
    );
    await user.selectOptions(
      within(drawer).getByLabelText(m.hours.toLabel.replace('{day}', dayName(2))),
      '14:00',
    );
    await user.click(within(drawer).getByRole('button', { name: m.hours.save }));

    expect(await screen.findByText(m.hours.saved)).toBeInTheDocument();
    expect(calls.put).toEqual([
      { weekday: 0, start: '16:00', end: '20:00' },
      { weekday: 2, start: '10:15', end: '14:00' },
    ]);
  });

  it('copies one day to all days', async () => {
    const calls = backend();
    const { user, drawer } = await open();
    await user.click(
      within(drawer).getByRole('button', { name: m.hours.copyLabel.replace('{day}', dayName(0)) }),
    );
    expect(within(drawer).queryByText(m.hours.closed)).toBeNull();
    await user.click(within(drawer).getByRole('button', { name: m.hours.save }));
    await waitFor(() => {
      expect((calls.put as unknown[]).length).toBe(7);
    });
  });

  it('removes a range and saves an empty week', async () => {
    const calls = backend();
    const { user, drawer } = await open();
    await user.click(
      within(drawer).getByRole('button', {
        name: m.hours.removeLabel.replace('{day}', dayName(0)),
      }),
    );
    await user.click(within(drawer).getByRole('button', { name: m.hours.save }));
    await waitFor(() => {
      expect(calls.put).toEqual([]);
    });
  });

  it('refuses overlapping ranges before calling the API', async () => {
    const calls = backend();
    const { user, drawer } = await open();
    await user.click(
      within(drawer).getByRole('button', { name: m.hours.addLabel.replace('{day}', dayName(0)) }),
    );
    const secondFrom = within(drawer)
      .getAllByLabelText(m.hours.fromLabel.replace('{day}', dayName(0)))
      .at(1);
    if (!secondFrom) throw new Error('the new range was not added');
    await user.selectOptions(secondFrom, '18:00');
    await user.click(within(drawer).getByRole('button', { name: m.hours.save }));
    expect(await within(drawer).findByText(m.hours.errors.rangesOverlap)).toBeInTheDocument();
    expect(calls.put).toBeUndefined();
  });

  it('shows an inverted range as an error', async () => {
    backend();
    const { user, drawer } = await open();
    await user.selectOptions(
      within(drawer).getByLabelText(m.hours.toLabel.replace('{day}', dayName(0))),
      '15:00',
    );
    await user.click(within(drawer).getByRole('button', { name: m.hours.save }));
    expect(await within(drawer).findByText(m.hours.errors.endBeforeStart)).toBeInTheDocument();
  });

  it('lists time off as the clinic wall clock', async () => {
    backend({ timeOff: [block] });
    const { drawer } = await open();
    const expected =
      locale === 'ar'
        ? 'الأحد 13 ديسمبر · 4:00 م – 6:00 م'
        : 'Sunday 13 December · 4:00 PM – 6:00 PM';
    expect(await within(drawer).findByText(expected)).toBeInTheDocument();
    expect(within(drawer).getByText('Conference')).toBeInTheDocument();
  });

  it('shows an empty state when nothing is blocked', async () => {
    backend();
    const { drawer } = await open();
    expect(await within(drawer).findByText(m.timeOff.empty.title)).toBeInTheDocument();
  });

  it('blocks a time with the offset of the chosen day and reports affected bookings', async () => {
    const calls = backend();
    const { user, drawer } = await open();
    await within(drawer).findByText(m.timeOff.empty.title);

    await user.selectOptions(within(drawer).getByLabelText(m.timeOff.day), '2026-12-13');
    await user.selectOptions(within(drawer).getByLabelText(m.timeOff.from), '09:30');
    await user.selectOptions(within(drawer).getByLabelText(m.timeOff.to), '11:00');
    await user.type(within(drawer).getByRole('textbox', { name: /./ }), 'Training');
    await user.click(within(drawer).getByRole('button', { name: m.timeOff.block }));

    expect(await screen.findByText(m.timeOff.blocked)).toBeInTheDocument();
    expect(calls.post).toEqual({
      startsAt: '2026-12-13T09:30:00+02:00',
      endsAt: '2026-12-13T11:00:00+02:00',
      reason: 'Training',
    });
    expect(within(drawer).getByRole('status')).toBeInTheDocument();
    expect(
      await within(drawer).findByText(
        locale === 'ar'
          ? 'الأحد 13 ديسمبر · 9:30 ص – 11:00 ص'
          : 'Sunday 13 December · 9:30 AM – 11:00 AM',
      ),
    ).toBeInTheDocument();
  });

  it('labels closed days in the day picker', async () => {
    backend();
    const { drawer } = await open();
    await within(drawer).findByText(m.timeOff.empty.title);
    const closed = locale === 'ar' ? 'السبت 12 ديسمبر' : 'Saturday 12 December';
    expect(
      within(drawer).getByRole('option', { name: m.timeOff.closedDay.replace('{day}', closed) }),
    ).toBeInTheDocument();
  });

  it('requires To to be after From', async () => {
    const calls = backend();
    const { user, drawer } = await open();
    await within(drawer).findByText(m.timeOff.empty.title);
    await user.selectOptions(within(drawer).getByLabelText(m.timeOff.from), '18:00');
    await user.selectOptions(within(drawer).getByLabelText(m.timeOff.to), '17:00');
    await user.click(within(drawer).getByRole('button', { name: m.timeOff.block }));
    expect(await within(drawer).findByText(m.timeOff.errors.endBeforeStart)).toBeInTheDocument();
    expect(calls.post).toBeUndefined();
  });

  it('removes a block', async () => {
    const calls = backend({ timeOff: [block] });
    const { user, drawer } = await open();
    const when =
      locale === 'ar'
        ? 'الأحد 13 ديسمبر · 4:00 م – 6:00 م'
        : 'Sunday 13 December · 4:00 PM – 6:00 PM';
    await user.click(
      await within(drawer).findByRole('button', {
        name: m.timeOff.removeLabel.replace('{when}', when),
      }),
    );
    expect(await screen.findByText(m.timeOff.removed)).toBeInTheDocument();
    expect(calls.deleted).toEqual(['t1']);
    expect(await within(drawer).findByText(m.timeOff.empty.title)).toBeInTheDocument();
  });

  it('shows an error and retries when time off cannot be loaded', async () => {
    backend();
    let failing = true;
    server.use(
      http.get(api('/admin/doctors/d1/time-off'), () =>
        failing ? new HttpResponse(null, { status: 500 }) : HttpResponse.json([]),
      ),
    );
    const { user, drawer } = await open();
    expect(await within(drawer).findByText(m.timeOff.loadError)).toBeInTheDocument();
    failing = false;
    await user.click(within(drawer).getByRole('button', { name: messages.common.retry }));
    expect(await within(drawer).findByText(m.timeOff.empty.title)).toBeInTheDocument();
  });
});
