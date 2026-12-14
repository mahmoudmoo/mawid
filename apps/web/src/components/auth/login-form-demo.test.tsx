import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';

import { adminUser } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { LoginForm } from './login-form';

const api = (path: string) => `${globalThis.location.origin}/api${path}`;
const demoOn = http.get(api('/auth/demo'), () =>
  HttpResponse.json({ enabled: true, roles: ['PATIENT', 'DOCTOR', 'CLINIC_ADMIN'] }),
);

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('LoginForm demo sign-in (%s)', (locale, messages) => {
  const t = messages.auth.login;

  function setup() {
    const onSignedIn = vi.fn();
    renderWithIntl(<LoginForm onSignedIn={onSignedIn} />, locale);
    return { onSignedIn, user: userEvent.setup() };
  }

  it('shows no demo section when demo mode is off (the API answers 404)', async () => {
    setup();
    await screen.findByText(t.adminsOnly);
    expect(screen.queryByText(t.demo.title)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: t.demo.admin })).not.toBeInTheDocument();
  });

  it('shows the admin demo button when demo mode is on', async () => {
    server.use(demoOn);
    setup();
    expect(await screen.findByRole('heading', { name: t.demo.title })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: t.demo.admin })).toBeEnabled();
  });

  it('signs in as the clinic admin with one tap and reports success', async () => {
    let body: unknown;
    server.use(
      demoOn,
      http.post(api('/auth/demo'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ user: adminUser });
      }),
    );
    const { user, onSignedIn } = setup();

    await user.click(await screen.findByRole('button', { name: t.demo.admin }));

    await waitFor(() => {
      expect(onSignedIn).toHaveBeenCalledTimes(1);
    });
    expect(body).toEqual({ role: 'CLINIC_ADMIN' });
  });

  it('shows the rate-limit message when the API refuses', async () => {
    server.use(
      demoOn,
      http.post(api('/auth/demo'), () =>
        HttpResponse.json(
          { error: { code: 'RATE_LIMITED', message: 'x', requestId: 'r' } },
          { status: 429 },
        ),
      ),
    );
    const { user, onSignedIn } = setup();

    await user.click(await screen.findByRole('button', { name: t.demo.admin }));

    expect(await screen.findByRole('alert')).toHaveTextContent(messages.auth.errors.RATE_LIMITED);
    expect(onSignedIn).not.toHaveBeenCalled();
  });
});
