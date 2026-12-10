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
const notSignedIn = http.get(api('/me'), () => new HttpResponse(null, { status: 401 }));
const refreshFails = http.post(api('/auth/refresh'), () => new HttpResponse(null, { status: 401 }));

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('LoginForm (%s)', (locale, messages) => {
  const t = messages.auth;

  function setup() {
    server.use(notSignedIn, refreshFails);
    const onSignedIn = vi.fn();
    renderWithIntl(<LoginForm onSignedIn={onSignedIn} />, locale);
    return { onSignedIn, user: userEvent.setup() };
  }

  it('renders the fields, the admins-only note and a disabled Google button', () => {
    setup();
    expect(screen.getByLabelText(t.login.email)).toBeInTheDocument();
    expect(screen.getByLabelText(t.login.password)).toHaveAttribute('type', 'password');
    expect(screen.getByRole('button', { name: t.login.google })).toBeDisabled();
    expect(screen.getByText(t.login.adminsOnly)).toBeInTheDocument();
  });

  it('shows validation errors and sends nothing for an empty form', async () => {
    const { user, onSignedIn } = setup();
    await user.click(screen.getByRole('button', { name: t.login.submit }));
    expect(await screen.findByText(t.errors.emailInvalid)).toBeInTheDocument();
    expect(screen.getByText(t.errors.passwordRequired)).toBeInTheDocument();
    expect(screen.getByLabelText(t.login.email)).toHaveAttribute('aria-invalid', 'true');
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it('signs in and reports success', async () => {
    const { user, onSignedIn } = setup();
    let body: unknown;
    server.use(
      http.post(api('/auth/login'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ user: adminUser });
      }),
    );
    await user.type(screen.getByLabelText(t.login.email), '  Admin@SmileCare.example ');
    await user.type(screen.getByLabelText(t.login.password), 'secret-pass');
    await user.click(screen.getByRole('button', { name: t.login.submit }));
    await waitFor(() => {
      expect(onSignedIn).toHaveBeenCalledTimes(1);
    });
    expect(body).toEqual({ email: 'admin@smilecare.example', password: 'secret-pass' });
  });

  it('shows a loading state while the request is in flight', async () => {
    const { user } = setup();
    let release: () => void = () => undefined;
    server.use(
      http.post(api('/auth/login'), async () => {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json({ user: adminUser });
      }),
    );
    await user.type(screen.getByLabelText(t.login.email), 'a@b.co');
    await user.type(screen.getByLabelText(t.login.password), 'x');
    await user.click(screen.getByRole('button', { name: t.login.submit }));
    const busy = await screen.findByRole('button', { name: t.login.submitting });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('aria-busy', 'true');
    release();
  });

  it.each([
    [401, 'INVALID_CREDENTIALS', t.errors.INVALID_CREDENTIALS],
    [429, 'RATE_LIMITED', t.errors.RATE_LIMITED],
    [500, 'INTERNAL_ERROR', t.errors.generic],
  ])('shows the localized message for a %s %s answer', async (status, code, message) => {
    const { user, onSignedIn } = setup();
    server.use(
      http.post(api('/auth/login'), () =>
        HttpResponse.json({ error: { code, message: 'x', requestId: 'r' } }, { status }),
      ),
    );
    await user.type(screen.getByLabelText(t.login.email), 'a@b.co');
    await user.type(screen.getByLabelText(t.login.password), 'wrong');
    await user.click(screen.getByRole('button', { name: t.login.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it('skips the form for a visitor who is already signed in', async () => {
    server.use(http.get(api('/me'), () => HttpResponse.json(adminUser)));
    const onSignedIn = vi.fn();
    renderWithIntl(<LoginForm onSignedIn={onSignedIn} />, locale);
    await waitFor(() => {
      expect(onSignedIn).toHaveBeenCalled();
    });
  });
});
