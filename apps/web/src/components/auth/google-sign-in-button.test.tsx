import { screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import * as gis from '@/lib/auth/google-identity';
import type { GoogleAccountsId } from '@/lib/auth/google-identity';
import { installFakeGoogle } from '@/test/google';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { GoogleSignInButton } from './google-sign-in-button';

const CLIENT_ID = '1-web.apps.googleusercontent.com';

// The real loader by default; single tests replace it to control when GIS "loads".
vi.mock('@/lib/auth/google-identity', async (importOriginal) => {
  const original: typeof gis = await importOriginal();
  return { ...original, loadGoogleIdentity: vi.fn(original.loadGoogleIdentity) };
});
const { loadGoogleIdentity } = gis;

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('GoogleSignInButton (%s)', (locale, messages) => {
  afterEach(() => {
    delete window.google;
    vi.mocked(loadGoogleIdentity).mockClear();
  });

  it("renders Google's button in the page language and passes the ID token on", async () => {
    const fake = installFakeGoogle();
    const onCredential = vi.fn();

    renderWithIntl(<GoogleSignInButton clientId={CLIENT_ID} onCredential={onCredential} />, locale);

    await waitFor(() => {
      expect(fake.id.renderButton).toHaveBeenCalledTimes(1);
    });
    expect(fake.id.initialize).toHaveBeenCalledWith(
      expect.objectContaining({ client_id: CLIENT_ID, ux_mode: 'popup' }),
    );
    expect(fake.id.renderButton).toHaveBeenCalledWith(
      screen.getByTestId('google-button'),
      expect.objectContaining({ text: 'continue_with', theme: 'outline', locale, width: 200 }),
    );
    expect(screen.queryByTestId('google-button-skeleton')).not.toBeInTheDocument();

    fake.signIn('header.payload.sig');
    expect(onCredential).toHaveBeenCalledWith('header.payload.sig');
  });

  it('ignores a popup that closed without a credential', async () => {
    const fake = installFakeGoogle();
    const onCredential = vi.fn();
    renderWithIntl(<GoogleSignInButton clientId={CLIENT_ID} onCredential={onCredential} />, locale);
    await waitFor(() => {
      expect(fake.id.renderButton).toHaveBeenCalled();
    });

    fake.signIn();

    expect(onCredential).not.toHaveBeenCalled();
  });

  it('shows a skeleton while loading and a localized note when GIS cannot load', async () => {
    let fail: (error: Error) => void = () => undefined;
    vi.mocked(loadGoogleIdentity).mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        fail = reject;
      }),
    );

    renderWithIntl(<GoogleSignInButton clientId={CLIENT_ID} onCredential={vi.fn()} />, locale);
    expect(screen.getByTestId('google-button-skeleton')).toBeInTheDocument();

    fail(new Error('offline'));
    expect(await screen.findByRole('status')).toHaveTextContent(
      messages.auth.login.googleUnavailable,
    );
  });

  it('does not touch the page after unmounting mid-load', async () => {
    let finish: (id: GoogleAccountsId) => void = () => undefined;
    vi.mocked(loadGoogleIdentity).mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const fake = installFakeGoogle();
    const { unmount } = renderWithIntl(
      <GoogleSignInButton clientId={CLIENT_ID} onCredential={vi.fn()} />,
      locale,
    );

    unmount();
    finish(fake.id);
    await Promise.resolve();

    expect(fake.id.initialize).not.toHaveBeenCalled();
  });
});
