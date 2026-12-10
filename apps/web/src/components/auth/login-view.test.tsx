import { screen, waitFor } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { adminUser } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { LoginView } from './login-view';

const replace = vi.fn();
let search = '';

vi.mock('@/i18n/navigation', () => ({
  usePathname: () => '/login',
  useRouter: () => ({ replace }),
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(search) }));

const me = (user: Record<string, unknown>) => {
  server.use(http.get(`${globalThis.location.origin}/api/me`, () => HttpResponse.json(user)));
};

beforeEach(() => {
  replace.mockClear();
  search = '';
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('LoginView (%s)', (locale, messages) => {
  it('shows the brand, heading and the language switch', () => {
    server.use(
      http.get(
        `${globalThis.location.origin}/api/me`,
        () => new HttpResponse(null, { status: 401 }),
      ),
      http.post(
        `${globalThis.location.origin}/api/auth/refresh`,
        () => new HttpResponse(null, { status: 401 }),
      ),
    );
    renderWithIntl(<LoginView />, locale);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(messages.auth.login.title);
    expect(screen.getByText(messages.common.appName)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: locale === 'en' ? 'العربية' : 'English' }),
    ).toBeInTheDocument();
  });

  it('goes to the requested dashboard page once signed in', async () => {
    search = 'next=%2Fcalendar';
    me(adminUser);
    renderWithIntl(<LoginView />, locale);
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/calendar');
    });
  });

  it('ignores an unsafe next target', async () => {
    search = 'next=https%3A%2F%2Fevil.example';
    me(adminUser);
    renderWithIntl(<LoginView />, locale);
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/overview');
    });
  });
});
