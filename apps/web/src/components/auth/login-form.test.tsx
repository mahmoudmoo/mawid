import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { adminUser } from '@/test/fixtures';
import { installFakeGoogle } from '@/test/google';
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

  it('renders the fields and the admins-only note, and hides Google sign-in when it is not configured', () => {
    setup();
    expect(screen.getByLabelText(t.login.email)).toBeInTheDocument();
    expect(screen.getByLabelText(t.login.password)).toHaveAttribute('type', 'password');
    expect(screen.queryByTestId('google-button')).not.toBeInTheDocument();
    expect(screen.queryByText(t.login.or)).not.toBeInTheDocument();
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

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('LoginForm with Google sign-in (%s)', (locale, messages) => {
  const t = messages.auth;
  const ID_TOKEN = 'google.id.token';

  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', '1-web.apps.googleusercontent.com');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    delete window.google;
  });

  async function setup() {
    server.use(notSignedIn, refreshFails);
    const google = installFakeGoogle();
    const onSignedIn = vi.fn();
    renderWithIntl(<LoginForm onSignedIn={onSignedIn} />, locale);
    await waitFor(() => {
      expect(google.id.renderButton).toHaveBeenCalled();
    });
    return { google, onSignedIn, user: userEvent.setup() };
  }

  it("shows Google's button above an 'or' divider", async () => {
    await setup();
    expect(screen.getByTestId('google-button')).toContainElement(
      screen.getByRole('button', { name: 'Google' }),
    );
    expect(screen.getByText(t.login.or)).toBeInTheDocument();
  });

  it('sends the ID token with the page language and signs in', async () => {
    const { google, onSignedIn } = await setup();
    let body: unknown;
    server.use(
      http.post(api('/auth/google'), async ({ request }) => {
        body = await request.json();
        return HttpResponse.json({ user: adminUser });
      }),
    );

    google.signIn(ID_TOKEN);

    await waitFor(() => {
      expect(onSignedIn).toHaveBeenCalledTimes(1);
    });
    expect(body).toEqual({ idToken: ID_TOKEN, locale });
  });

  it('shows a progress note while the API verifies the token', async () => {
    const { google } = await setup();
    let release: () => void = () => undefined;
    server.use(
      http.post(api('/auth/google'), async () => {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        return HttpResponse.json({ user: adminUser });
      }),
    );

    google.signIn(ID_TOKEN);

    expect(await screen.findByText(t.login.googleSigningIn)).toBeInTheDocument();
    release();
  });

  it('shows no error when the user closes Google without choosing an account', async () => {
    const { google, onSignedIn } = await setup();
    google.signIn();
    await Promise.resolve();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it.each([
    [401, 'GOOGLE_TOKEN_INVALID', t.errors.GOOGLE_TOKEN_INVALID],
    [403, 'GOOGLE_EMAIL_UNVERIFIED', t.errors.GOOGLE_EMAIL_UNVERIFIED],
    [503, 'GOOGLE_SIGN_IN_DISABLED', t.errors.GOOGLE_SIGN_IN_DISABLED],
    [409, 'CONFLICT', t.errors.generic],
  ])('shows the localized message for a %s %s answer', async (status, code, message) => {
    const { google, onSignedIn } = await setup();
    server.use(
      http.post(api('/auth/google'), () =>
        HttpResponse.json({ error: { code, message: 'x', requestId: 'r' } }, { status }),
      ),
    );

    google.signIn(ID_TOKEN);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(onSignedIn).not.toHaveBeenCalled();
  });

  it('a new password attempt replaces an old Google error', async () => {
    const { google, user } = await setup();
    server.use(
      http.post(api('/auth/google'), () =>
        HttpResponse.json(
          { error: { code: 'GOOGLE_TOKEN_INVALID', message: 'x', requestId: 'r' } },
          { status: 401 },
        ),
      ),
      http.post(api('/auth/login'), () =>
        HttpResponse.json(
          { error: { code: 'INVALID_CREDENTIALS', message: 'x', requestId: 'r' } },
          { status: 401 },
        ),
      ),
    );
    google.signIn(ID_TOKEN);
    expect(await screen.findByRole('alert')).toHaveTextContent(t.errors.GOOGLE_TOKEN_INVALID);

    await user.type(screen.getByLabelText(t.login.email), 'a@b.co');
    await user.type(screen.getByLabelText(t.login.password), 'wrong');
    await user.click(screen.getByRole('button', { name: t.login.submit }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(t.errors.INVALID_CREDENTIALS);
    });
  });
});
