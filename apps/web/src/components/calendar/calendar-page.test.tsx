import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';
import type { CalendarDay, CalendarSlot, StaffBooking } from '@mawid/shared';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { CalendarPage } from './calendar-page';

/** Matchers for labels that end in the required marker (`*`). */
const startsWith = (text: string) => (content: string) => content.startsWith(text);
const includes = (text: string) => (name: string) => name.includes(text);
const api = (path: string) => `${globalThis.location.origin}/api${path}`;
const dent = { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' };
const derm = { key: 'derm', nameEn: 'Dermatology', nameAr: 'جلدية' };

function booking(overrides: Partial<StaffBooking> = {}): StaffBooking {
  return {
    id: 'b1',
    code: 'MW-2001',
    status: 'CONFIRMED',
    source: 'PHONE',
    startsAt: '2026-12-10T16:30:00+02:00',
    endsAt: '2026-12-10T17:00:00+02:00',
    timeZone: 'Africa/Cairo',
    doctor: {
      id: 'd1',
      nameEn: 'Dr. Ahmed Samir',
      nameAr: 'د. أحمد سمير',
      specialty: dent,
      feeEgp: 300,
    },
    cancelledAt: null,
    rescheduledFromId: null,
    rescheduledTo: null,
    needsReschedule: false,
    patient: { id: 'p1', fullName: 'Mariam Tarek', phone: '+201001234567' },
    ...overrides,
  };
}

const slot = (time: string, rest: Partial<CalendarSlot> = {}): CalendarSlot => ({
  startsAt: `2026-12-10T${time}:00+02:00`,
  endsAt: `2026-12-10T${time}:00+02:00`,
  state: 'FREE',
  past: false,
  booking: null,
  timeOffReason: null,
  ...rest,
});

const day = (date = '2026-12-10'): CalendarDay => ({
  date,
  timeZone: 'Africa/Cairo',
  doctors: [
    {
      id: 'd1',
      nameEn: 'Dr. Ahmed Samir',
      nameAr: 'د. أحمد سمير',
      specialty: dent,
      visitMinutes: 30,
      slots: [
        slot('16:00'),
        slot('16:30', { state: 'BOOKED', booking: booking() }),
        slot('17:00', {
          state: 'BOOKED',
          booking: booking({
            id: 'b2',
            source: 'APP',
            needsReschedule: true,
            patient: { id: 'p2', fullName: 'Youssef Ali', phone: null },
          }),
        }),
        slot('17:30', {
          state: 'BOOKED',
          booking: booking({
            id: 'b3',
            source: 'AGENT',
            patient: { id: 'p3', fullName: 'Rana Samy', phone: null },
          }),
        }),
      ],
    },
    {
      id: 'd2',
      nameEn: 'Dr. Mona Adel',
      nameAr: 'د. منى عادل',
      specialty: derm,
      visitMinutes: 30,
      slots: [
        slot('16:00', { past: true }),
        slot('16:30', { state: 'TIME_OFF', timeOffReason: 'Conference' }),
      ],
    },
  ],
});

function backend(data: CalendarDay = day()) {
  const requests: string[] = [];
  server.use(
    http.get(api('/admin/calendar'), ({ request }) => {
      requests.push(new URL(request.url).search);
      return HttpResponse.json(data);
    }),
  );
  return requests;
}

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('CalendarPage (%s)', (locale, messages) => {
  const m = messages.calendar;
  const doctor = (en: string, ar: string) => (locale === 'ar' ? ar : en);
  const render = () => renderWithIntl(<CalendarPage />, locale, { toasts: true });

  it('shows a loading state, then every state of the grid and the legend', async () => {
    backend();
    render();
    expect(screen.getByRole('status', { name: messages.common.loading })).toBeInTheDocument();

    const table = await screen.findByRole('table');
    const legend = within(screen.getByRole('list', { name: m.legend.label }));
    expect(legend.getAllByRole('listitem')).toHaveLength(4);
    for (const text of [m.legend.APP, m.legend.AGENT, m.legend.PHONE, m.legend.TIME_OFF]) {
      expect(legend.getByText(text)).toBeInTheDocument();
    }
    expect(within(table).getByText('Mariam Tarek').closest('button')).toHaveAttribute(
      'data-source',
      'PHONE',
    );
    expect(within(table).getByText('Youssef Ali').closest('button')).toHaveAttribute(
      'data-source',
      'APP',
    );
    expect(within(table).getByText('Rana Samy').closest('button')).toHaveAttribute(
      'data-source',
      'AGENT',
    );
    expect(within(table).getByText(m.cell.timeOff)).toBeInTheDocument();
    expect(within(table).getByText('Conference')).toBeInTheDocument();
    // Free future cell: one "Add" button. A past free cell has nothing in it.
    expect(within(table).getAllByRole('button', { name: includes(m.cell.add) })).toHaveLength(1);
  });

  it('puts the first doctor first in en and on the right in ar (RTL column order)', async () => {
    backend();
    render();
    const table = await screen.findByRole('table');
    const headers = within(table).getAllByRole('columnheader');
    expect(headers[1]).toHaveTextContent(doctor('Dr. Ahmed Samir', 'د. أحمد سمير'));
    expect(headers[2]).toHaveTextContent(doctor('Dr. Mona Adel', 'د. منى عادل'));
  });

  it('asks the API for today first, then moves a day with the next and previous buttons', async () => {
    const requests = backend();
    render();
    const user = userEvent.setup();
    await screen.findByRole('table');
    expect(requests[0]).toBe('');
    await user.click(screen.getByRole('button', { name: m.nav.next }));
    await waitFor(() => {
      expect(requests).toContain('?date=2026-12-11');
    });
    await user.click(screen.getByRole('button', { name: m.nav.previous }));
    await user.click(screen.getByRole('button', { name: m.nav.previous }));
    await waitFor(() => {
      expect(requests).toContain('?date=2026-12-09');
    });
  });

  it('jumps to a picked date', async () => {
    const requests = backend();
    render();
    await screen.findByRole('table');
    const picker = screen.getByLabelText(m.nav.pickDate);
    const { fireEvent } = await import('@testing-library/react');
    fireEvent.change(picker, { target: { value: '2026-12-24' } });
    await waitFor(() => {
      expect(requests).toContain('?date=2026-12-24');
    });
  });

  it('shows an empty state when nobody works that day, and an error with retry', async () => {
    const empty = day();
    empty.doctors.forEach((d) => {
      d.slots = [];
    });
    backend(empty);
    render();
    expect(await screen.findByText(m.empty.title)).toBeInTheDocument();
  });

  it('shows an error with a retry that reloads', async () => {
    let calls = 0;
    server.use(
      http.get(api('/admin/calendar'), () => {
        calls += 1;
        return calls === 1 ? new HttpResponse(null, { status: 500 }) : HttpResponse.json(day());
      }),
    );
    render();
    expect(await screen.findByText(m.loadError)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: messages.common.retry }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  describe('add phone booking', () => {
    async function openPanel() {
      backend();
      render();
      const user = userEvent.setup();
      await screen.findByRole('table');
      await user.click(screen.getByRole('button', { name: includes(m.cell.add) }));
      return user;
    }
    const nameField = () => screen.getByLabelText(startsWith(m.add.patientName));
    const phoneField = () => screen.getByLabelText(startsWith(m.add.patientPhone));

    it('shows doctor, date and time read-only and validates before calling the API', async () => {
      const user = await openPanel();
      let posted = false;
      server.use(
        http.post(api('/admin/bookings'), () => {
          posted = true;
          return HttpResponse.json({}, { status: 201 });
        }),
      );
      expect(screen.getByLabelText(m.add.doctor)).toHaveAttribute('readonly');
      expect(screen.getByLabelText(m.add.time)).toHaveValue(doctor('4:00 PM', '4:00 م'));
      await user.click(screen.getByRole('button', { name: m.add.save }));
      expect(screen.getByText(m.errors.fullNameTooShort)).toBeInTheDocument();
      expect(screen.getByText(m.errors.phoneInvalid)).toBeInTheDocument();
      expect(nameField()).toHaveAttribute('aria-invalid', 'true');
      expect(posted).toBe(false);
    });

    it('books the slot, closes the panel and refreshes the grid', async () => {
      const user = await openPanel();
      let body: unknown;
      server.use(
        http.post(api('/admin/bookings'), async ({ request }) => {
          body = await request.json();
          return HttpResponse.json({ booking: booking() }, { status: 201 });
        }),
      );
      await user.type(nameField(), 'Hassan Mahmoud');
      await user.type(phoneField(), '+20 100 123 4567');
      await user.click(screen.getByRole('button', { name: m.add.save }));
      expect(await screen.findByText(m.toast.added)).toBeInTheDocument();
      expect(body).toEqual({
        doctorId: 'd1',
        startsAt: '2026-12-10T16:00:00+02:00',
        patientName: 'Hassan Mahmoud',
        patientPhone: '+20 100 123 4567',
      });
      expect(screen.queryByRole('heading', { name: m.add.title })).not.toBeInTheDocument();
    });

    it('tells the admin the time was just taken and re-reads the day', async () => {
      const user = await openPanel();
      let reads = 0;
      server.use(
        http.get(api('/admin/calendar'), () => {
          reads += 1;
          return HttpResponse.json(day());
        }),
        http.post(api('/admin/bookings'), () =>
          HttpResponse.json(
            { error: { code: 'SLOT_TAKEN', message: 'x', requestId: 'r' } },
            { status: 409 },
          ),
        ),
      );
      await user.type(nameField(), 'Hassan Mahmoud');
      await user.type(phoneField(), '+20 100 123 4567');
      await user.click(screen.getByRole('button', { name: m.add.save }));
      expect(await screen.findByText(m.errors.SLOT_TAKEN)).toBeInTheDocument();
      await waitFor(() => {
        expect(reads).toBeGreaterThan(0);
      });
    });
  });

  describe('bookings that need a new time (MAW-23)', () => {
    it('marks only the flagged booking with a warning icon', async () => {
      backend();
      render();
      const table = await screen.findByRole('table');
      const flagged = within(table).getByText('Youssef Ali').closest('button');
      expect(flagged).toHaveAttribute('data-needs-reschedule', 'true');
      expect(
        within(flagged as HTMLElement).getByRole('img', { name: m.cell.needsReschedule }),
      ).toBeInTheDocument();
      const plain = within(table).getByText('Mariam Tarek').closest('button');
      expect(plain).not.toHaveAttribute('data-needs-reschedule');
      expect(within(table).getAllByTestId('needs-reschedule-icon')).toHaveLength(1);
    });

    it('explains it in the booking details', async () => {
      backend();
      render();
      const user = userEvent.setup();
      const table = await screen.findByRole('table');
      await user.click(within(table).getByText('Youssef Ali'));
      const panel = await screen.findByRole('dialog', { name: m.details.title });
      expect(within(panel).getByText(m.details.needsReschedule)).toBeInTheDocument();
    });

    it('shows no note for a booking that is fine', async () => {
      backend();
      render();
      const user = userEvent.setup();
      const table = await screen.findByRole('table');
      await user.click(within(table).getByText('Mariam Tarek'));
      const panel = await screen.findByRole('dialog', { name: m.details.title });
      expect(within(panel).queryByText(m.details.needsReschedule)).not.toBeInTheDocument();
    });
  });

  describe('booking details and cancel', () => {
    async function openBooking() {
      backend();
      render();
      const user = userEvent.setup();
      const table = await screen.findByRole('table');
      await user.click(within(table).getByText('Mariam Tarek'));
      return user;
    }

    it('opens the details of a booked cell', async () => {
      await openBooking();
      const panel = await screen.findByRole('dialog', { name: m.details.title });
      expect(within(panel).getByText('Mariam Tarek')).toBeInTheDocument();
      expect(within(panel).getByText('+201001234567')).toBeInTheDocument();
      expect(within(panel).getByText('MW-2001')).toBeInTheDocument();
      expect(within(panel).getByText(m.status.CONFIRMED)).toBeInTheDocument();
    });

    it('asks to confirm, then cancels and shows the cell free again', async () => {
      const user = await openBooking();
      let cancelled = false;
      server.use(
        http.post(api('/bookings/b1/cancel'), () => {
          cancelled = true;
          return HttpResponse.json({ booking: booking({ status: 'CANCELLED' }) });
        }),
      );
      const panel = await screen.findByRole('dialog', { name: m.details.title });
      await user.click(within(panel).getByRole('button', { name: m.details.cancel }));
      const dialog = await screen.findByRole('dialog', { name: m.cancelDialog.title });
      expect(cancelled).toBe(false);
      await user.click(within(dialog).getByRole('button', { name: m.cancelDialog.confirm }));
      expect(await screen.findByText(m.toast.cancelled)).toBeInTheDocument();
      expect(cancelled).toBe(true);
    });

    it('keeps the booking when the admin backs out of the dialog', async () => {
      const user = await openBooking();
      const panel = await screen.findByRole('dialog', { name: m.details.title });
      await user.click(within(panel).getByRole('button', { name: m.details.cancel }));
      const dialog = await screen.findByRole('dialog', { name: m.cancelDialog.title });
      await user.click(within(dialog).getByRole('button', { name: m.cancelDialog.keep }));
      expect(screen.queryByRole('dialog', { name: m.cancelDialog.title })).not.toBeInTheDocument();
    });

    it('shows the API error when cancelling fails', async () => {
      const user = await openBooking();
      server.use(
        http.post(api('/bookings/b1/cancel'), () =>
          HttpResponse.json(
            { error: { code: 'BOOKING_NOT_ACTIVE', message: 'x', requestId: 'r' } },
            { status: 409 },
          ),
        ),
      );
      const panel = await screen.findByRole('dialog', { name: m.details.title });
      await user.click(within(panel).getByRole('button', { name: m.details.cancel }));
      const dialog = await screen.findByRole('dialog', { name: m.cancelDialog.title });
      await user.click(within(dialog).getByRole('button', { name: m.cancelDialog.confirm }));
      expect(await screen.findByText(m.errors.BOOKING_NOT_ACTIVE)).toBeInTheDocument();
    });
  });
});
