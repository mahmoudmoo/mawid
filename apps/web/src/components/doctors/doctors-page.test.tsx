import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';
import type { AdminDoctor } from '@mawid/shared';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { DoctorsPage } from './doctors-page';

/** Label text may end in the required marker, and contains regex characters such as parentheses. */
const lbl = (text: string) =>
  // eslint-disable-next-line security/detect-non-literal-regexp -- test helper; the input is a message string, escaped
  new RegExp('^' + text.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`));
const api = (path: string) => `${globalThis.location.origin}/api${path}`;

const dent = { key: 'dent', nameEn: 'Dentistry', nameAr: 'أسنان' };
const derm = { key: 'derm', nameEn: 'Dermatology', nameAr: 'جلدية' };
const specialties = [dent, derm];

const ahmed: AdminDoctor = {
  id: 'd1',
  nameEn: 'Dr. Ahmed Samir',
  nameAr: 'د. أحمد سمير',
  specialty: dent,
  bioEn: 'Bio',
  bioAr: 'نبذة',
  feeEgp: 300,
  visitMinutes: 30,
  ratingAvg: 4.9,
  ratingCount: 10,
  acceptingBookings: true,
  linkedUser: { email: 'ahmed@smilecare.example', fullName: 'Ahmed Samir' },
  workingHours: [
    { weekday: 0, start: '16:00', end: '20:00' },
    { weekday: 1, start: '16:00', end: '20:00' },
  ],
};
const mona: AdminDoctor = {
  ...ahmed,
  id: 'd2',
  nameEn: 'Dr. Mona Adel',
  nameAr: 'د. منى عادل',
  specialty: derm,
  feeEgp: 350,
  visitMinutes: 45,
  linkedUser: null,
  workingHours: [],
};

function backend(initial: AdminDoctor[] = [ahmed, mona]) {
  server.use(
    http.get(api('/admin/doctors'), () => HttpResponse.json(initial)),
    http.get(api('/specialties'), () => HttpResponse.json(specialties)),
  );
}

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('DoctorsPage (%s)', (locale, messages) => {
  const m = messages.doctors;
  const name = (d: AdminDoctor) => (locale === 'ar' ? d.nameAr : d.nameEn);
  const render = () => renderWithIntl(<DoctorsPage />, locale, { toasts: true });

  it('shows a loading state, then the doctors table', async () => {
    backend();
    render();
    expect(screen.getByRole('status', { name: messages.common.loading })).toBeInTheDocument();

    const table = await screen.findByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(rows).toHaveLength(3);
    const [, ahmedRow, monaRow] = rows as [HTMLElement, HTMLElement, HTMLElement];
    expect(within(ahmedRow).getByText(name(ahmed))).toBeInTheDocument();
    expect(within(ahmedRow).getByText(locale === 'ar' ? 'أسنان' : 'Dentistry')).toBeInTheDocument();
    expect(within(ahmedRow).getByText(m.feeValue.replace('{fee}', '300'))).toBeInTheDocument();
    expect(within(monaRow).getByText(m.visitValue.replace('{minutes}', '45'))).toBeInTheDocument();
    // Days that share the same hours are summarized on one line; no hours yet reads "not set".
    expect(
      within(ahmedRow).getByText(locale === 'ar' ? /الأحد، الاثنين/ : /Sun, Mon/),
    ).toBeInTheDocument();
    expect(
      within(ahmedRow).getByText(locale === 'ar' ? '4:00 م – 8:00 م' : '4:00 PM – 8:00 PM'),
    ).toBeInTheDocument();
    // The time range is one unbreakable unit so a lone dash never ends a wrapped line.
    expect(
      within(ahmedRow).getByText(locale === 'ar' ? '4:00 م – 8:00 م' : '4:00 PM – 8:00 PM'),
    ).toHaveClass('whitespace-nowrap');
    expect(within(monaRow).getByText(m.hoursPending)).toBeInTheDocument();
    expect(within(ahmedRow).getByText(/ahmed@smilecare\.example/)).toBeInTheDocument();
    // Only a doctor without a login can be linked.
    expect(
      within(ahmedRow).queryByRole('button', { name: m.linkLabel.replace('{name}', name(ahmed)) }),
    ).toBeNull();
    expect(
      within(monaRow).getByRole('button', { name: m.linkLabel.replace('{name}', name(mona)) }),
    ).toBeInTheDocument();
  });

  it('shows an empty state that opens the add form', async () => {
    backend([]);
    render();
    expect(await screen.findByText(m.empty.title)).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: m.add });
    expect(buttons).toHaveLength(2); // header button and the empty state's call to action
    const [, emptyAction] = buttons as [HTMLElement, HTMLElement];
    await userEvent.setup().click(emptyAction);
    expect(screen.getByRole('heading', { name: m.addTitle })).toBeInTheDocument();
  });

  it('shows an error with a retry that reloads', async () => {
    let calls = 0;
    server.use(
      http.get(api('/admin/doctors'), () => {
        calls += 1;
        return calls === 1 ? new HttpResponse(null, { status: 500 }) : HttpResponse.json([ahmed]);
      }),
      http.get(api('/specialties'), () => HttpResponse.json(specialties)),
    );
    render();
    expect(await screen.findByText(m.loadError)).toBeInTheDocument();
    await userEvent.setup().click(screen.getByRole('button', { name: messages.common.retry }));
    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  describe('add doctor', () => {
    async function openForm() {
      backend();
      render();
      await screen.findByRole('table');
      const user = userEvent.setup();
      await user.click(screen.getByRole('button', { name: m.add }));
      return user;
    }

    it('validates before calling the API', async () => {
      const user = await openForm();
      let posted = false;
      server.use(
        http.post(api('/admin/doctors'), () => {
          posted = true;
          return HttpResponse.json(ahmed, { status: 201 });
        }),
      );

      await user.click(screen.getByRole('button', { name: m.form.create }));

      expect(screen.getAllByText(m.errors.nameInvalid)).toHaveLength(2);
      expect(screen.getByText(m.errors.specialtyInvalid)).toBeInTheDocument();
      expect(screen.getByText(m.errors.feeInvalid)).toBeInTheDocument();
      expect(posted).toBe(false);
      expect(screen.getByLabelText(lbl(m.form.fee))).toHaveAttribute('aria-invalid', 'true');
    });

    it('creates the doctor, closes the form and shows the new row', async () => {
      const user = await openForm();
      let body: unknown;
      const created: AdminDoctor = { ...mona, id: 'd3', nameEn: 'Dr. New', nameAr: 'د. جديد' };
      server.use(
        http.post(api('/admin/doctors'), async ({ request }) => {
          body = await request.json();
          return HttpResponse.json(created, { status: 201 });
        }),
      );

      await user.type(screen.getByLabelText(lbl(m.form.nameEn)), 'Dr. New');
      await user.type(screen.getByLabelText(lbl(m.form.nameAr)), 'د. جديد');
      await user.selectOptions(screen.getByLabelText(lbl(m.form.specialty)), 'derm');
      await user.type(screen.getByLabelText(lbl(m.form.fee)), '350');
      await user.selectOptions(screen.getByLabelText(lbl(m.form.visitMinutes)), '45');
      await user.click(screen.getByRole('button', { name: m.form.create }));

      expect(await screen.findByText(m.toast.created)).toBeInTheDocument();
      expect(body).toEqual({
        nameEn: 'Dr. New',
        nameAr: 'د. جديد',
        specialtyKey: 'derm',
        feeEgp: 350,
        visitMinutes: 45,
        bioEn: '',
        bioAr: '',
      });
      expect(screen.getByText(name(created))).toBeInTheDocument();
      expect(screen.queryByRole('heading', { name: m.addTitle })).not.toBeInTheDocument();
    });

    it('shows the API error and keeps the form', async () => {
      const user = await openForm();
      server.use(
        http.post(api('/admin/doctors'), () =>
          HttpResponse.json(
            { error: { code: 'VALIDATION_ERROR', message: 'x', requestId: 'r' } },
            { status: 400 },
          ),
        ),
      );
      await user.type(screen.getByLabelText(lbl(m.form.nameEn)), 'Dr. New');
      await user.type(screen.getByLabelText(lbl(m.form.nameAr)), 'د. جديد');
      await user.selectOptions(screen.getByLabelText(lbl(m.form.specialty)), 'dent');
      await user.type(screen.getByLabelText(lbl(m.form.fee)), '350');
      await user.click(screen.getByRole('button', { name: m.form.create }));

      expect(await screen.findByText(m.errors.VALIDATION_ERROR)).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: m.addTitle })).toBeInTheDocument();
    });

    it('closes without saving on cancel', async () => {
      const user = await openForm();
      await user.click(screen.getByRole('button', { name: messages.common.cancel }));
      expect(screen.queryByRole('heading', { name: m.addTitle })).not.toBeInTheDocument();
    });
  });

  describe('accepting toggle', () => {
    it('flips at once and keeps the server answer', async () => {
      backend();
      let resolve: () => void = () => undefined;
      const gate = new Promise<void>((r) => {
        resolve = r;
      });
      server.use(
        http.patch(api('/admin/doctors/d1'), async ({ request }) => {
          expect(await request.json()).toEqual({ acceptingBookings: false });
          await gate;
          return HttpResponse.json({ ...ahmed, acceptingBookings: false });
        }),
      );
      render();
      const toggle = await screen.findByRole('switch', {
        name: m.toggleLabel.replace('{name}', name(ahmed)),
      });
      expect(toggle).toBeChecked();

      await userEvent.setup().click(toggle);
      // Optimistic: unchecked before the server has answered.
      await waitFor(() => {
        expect(toggle).not.toBeChecked();
      });
      resolve();
      await waitFor(() => {
        expect(toggle).not.toBeChecked();
      });
      expect(screen.getByText(m.acceptingOff)).toBeInTheDocument();
    });

    it('rolls back and tells the admin when the server refuses', async () => {
      backend();
      server.use(
        http.patch(api('/admin/doctors/d1'), () => new HttpResponse(null, { status: 500 })),
      );
      render();
      const toggle = await screen.findByRole('switch', {
        name: m.toggleLabel.replace('{name}', name(ahmed)),
      });

      await userEvent.setup().click(toggle);

      expect(await screen.findByText(m.toast.toggleFailed)).toBeInTheDocument();
      expect(toggle).toBeChecked();
      expect(screen.getAllByText(m.acceptingOn)).toHaveLength(2);
    });
  });

  describe('edit drawer', () => {
    it('starts from the doctor, saves changes and closes', async () => {
      backend();
      let body: Record<string, unknown> = {};
      server.use(
        http.patch(api('/admin/doctors/d1'), async ({ request }) => {
          body = (await request.json()) as Record<string, unknown>;
          return HttpResponse.json({ ...ahmed, feeEgp: 500 });
        }),
      );
      render();
      const user = userEvent.setup();
      await user.click(
        await screen.findByRole('button', { name: m.editLabel.replace('{name}', name(ahmed)) }),
      );

      const dialog = await screen.findByRole('dialog', { name: m.drawer.title });
      const fee = within(dialog).getByLabelText(lbl(m.form.fee));
      expect(fee).toHaveValue(300);
      expect(within(dialog).getByLabelText(lbl(m.form.nameEn))).toHaveValue(ahmed.nameEn);
      await user.clear(fee);
      await user.type(fee, '500');
      await user.click(within(dialog).getByRole('button', { name: m.form.save }));

      expect(await screen.findByText(m.toast.updated)).toBeInTheDocument();
      expect(body).toMatchObject({ feeEgp: 500, specialtyKey: 'dent', visitMinutes: 30 });
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
      expect(screen.getByText(m.feeValue.replace('{fee}', '500'))).toBeInTheDocument();
    });

    it('closes on cancel and shows an API failure inside the drawer', async () => {
      backend();
      server.use(
        http.patch(api('/admin/doctors/d1'), () => new HttpResponse(null, { status: 500 })),
      );
      render();
      const user = userEvent.setup();
      await user.click(
        await screen.findByRole('button', { name: m.editLabel.replace('{name}', name(ahmed)) }),
      );
      const dialog = await screen.findByRole('dialog');
      await user.click(within(dialog).getByRole('button', { name: m.form.save }));
      expect(await within(dialog).findByText(m.errors.generic)).toBeInTheDocument();
      await user.click(within(dialog).getByRole('button', { name: messages.common.cancel }));
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
    });
  });

  describe('link login', () => {
    async function openLink() {
      backend();
      render();
      const user = userEvent.setup();
      await user.click(
        await screen.findByRole('button', { name: m.linkLabel.replace('{name}', name(mona)) }),
      );
      return { user, dialog: await screen.findByRole('dialog', { name: m.linkDialog.title }) };
    }

    it('rejects a malformed email without a request', async () => {
      const { user, dialog } = await openLink();
      await user.type(within(dialog).getByLabelText(lbl(m.linkDialog.email)), 'nope');
      await user.click(within(dialog).getByRole('button', { name: m.linkDialog.continue }));
      expect(within(dialog).getByText(m.errors.emailInvalid)).toBeInTheDocument();
    });

    it('asks for confirmation, then links and shows the login', async () => {
      const { user, dialog } = await openLink();
      let body: unknown;
      server.use(
        http.post(api('/admin/doctors/d2/link-user'), async ({ request }) => {
          body = await request.json();
          return HttpResponse.json({
            ...mona,
            linkedUser: { email: 'mona@example.com', fullName: 'Mona' },
          });
        }),
      );
      await user.type(within(dialog).getByLabelText(lbl(m.linkDialog.email)), ' Mona@Example.com ');
      await user.click(within(dialog).getByRole('button', { name: m.linkDialog.continue }));

      // Nothing has been sent yet: this is only the confirmation step.
      expect(body).toBeUndefined();
      const confirm = await screen.findByRole('dialog', {
        name: m.linkDialog.confirmTitle.replace('{email}', 'mona@example.com'),
      });
      await user.click(within(confirm).getByRole('button', { name: m.linkDialog.confirm }));

      expect(await screen.findByText(m.toast.linked)).toBeInTheDocument();
      expect(body).toEqual({ email: 'mona@example.com' });
      expect(await screen.findByText(/mona@example\.com/)).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('goes back from the confirmation, and shows an already-linked error', async () => {
      const { user, dialog } = await openLink();
      server.use(
        http.post(api('/admin/doctors/d2/link-user'), () =>
          HttpResponse.json(
            { error: { code: 'USER_ALREADY_LINKED', message: 'x', requestId: 'r' } },
            { status: 409 },
          ),
        ),
      );
      await user.type(within(dialog).getByLabelText(lbl(m.linkDialog.email)), 'a@b.eg');
      await user.click(within(dialog).getByRole('button', { name: m.linkDialog.continue }));
      await user.click(await screen.findByRole('button', { name: m.linkDialog.back }));
      expect(screen.getByRole('dialog', { name: m.linkDialog.title })).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: m.linkDialog.continue }));
      await user.click(await screen.findByRole('button', { name: m.linkDialog.confirm }));

      expect(await screen.findByText(m.errors.USER_ALREADY_LINKED)).toBeInTheDocument();
      // Going back clears the error.
      await user.click(screen.getByRole('button', { name: m.linkDialog.back }));
      expect(screen.queryByText(m.errors.USER_ALREADY_LINKED)).not.toBeInTheDocument();
    });

    it('closes on Escape', async () => {
      const { user } = await openLink();
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      });
    });
  });
});
