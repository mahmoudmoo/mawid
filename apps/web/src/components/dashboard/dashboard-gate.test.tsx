import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { adminUser, patientUser } from '@/test/fixtures';
import { server } from '@/test/msw/server';
import { renderWithIntl } from '@/test/render';

import ar from '../../../messages/ar.json';
import en from '../../../messages/en.json';
import { DashboardGate } from './dashboard-gate';

const replace = vi.fn();
let pathname = '/overview';

vi.mock('@/i18n/navigation', () => ({
  usePathname: () => pathname,
  useRouter: () => ({ replace }),
  Link: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));

const api = (path: string) => `${globalThis.location.origin}/api${path}`;
const meIs = (user: Record<string, unknown>) => {
  server.use(http.get(api('/me'), () => HttpResponse.json(user)));
};

beforeEach(() => {
  replace.mockClear();
  pathname = '/overview';
});

describe.each([
  ['en', en],
  ['ar', ar],
] as const)('DashboardGate (%s)', (locale, messages) => {
  it('shows the shell and the page for a clinic admin', async () => {
    meIs(adminUser);
    renderWithIntl(<DashboardGate>page body</DashboardGate>, locale);
    expect(await screen.findByText('page body')).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: messages.dashboard.nav.label });
    expect(within(nav).getAllByRole('link')).toHaveLength(4);
    expect(
      screen.getByText(messages.auth.signedInAs.replace('{role}', messages.auth.roleAdmin)),
    ).toBeInTheDocument();
  });

  it('marks only the current section with aria-current', async () => {
    pathname = '/doctors';
    meIs(adminUser);
    renderWithIntl(<DashboardGate>x</DashboardGate>, locale);
    const current = await screen.findByRole('link', { name: messages.dashboard.nav.doctors });
    expect(current).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: messages.dashboard.nav.overview })).not.toHaveAttribute(
      'aria-current',
    );
  });

  it('offers the other language in the sidebar', async () => {
    meIs(adminUser);
    renderWithIntl(<DashboardGate>x</DashboardGate>, locale);
    await screen.findByText('x');
    expect(
      screen.getByRole('button', { name: locale === 'en' ? 'العربية' : 'English' }),
    ).toBeInTheDocument();
  });

  it('shows the admins-only page, not the content, to a patient', async () => {
    meIs(patientUser);
    renderWithIntl(<DashboardGate>secret data</DashboardGate>, locale);
    expect(
      await screen.findByRole('heading', { name: messages.auth.notAdmin.title }),
    ).toBeInTheDocument();
    expect(screen.queryByText('secret data')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
    expect(screen.getByText(/Youssef Ali/)).toBeInTheDocument();
  });

  it('signs out through the API and returns to the login page', async () => {
    meIs(adminUser);
    let loggedOut = false;
    server.use(
      http.post(api('/auth/logout'), () => {
        loggedOut = true;
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderWithIntl(<DashboardGate>x</DashboardGate>, locale);
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: messages.auth.signOut }));
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login');
    });
    expect(loggedOut).toBe(true);
  });

  it('still leaves the dashboard when the logout call fails', async () => {
    meIs(patientUser);
    server.use(http.post(api('/auth/logout'), () => HttpResponse.error()));
    renderWithIntl(<DashboardGate>x</DashboardGate>, locale);
    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: messages.auth.signOut }));
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login');
    });
  });

  it('sends a signed-out visitor to the login page, remembering the page', async () => {
    pathname = '/calendar';
    server.use(
      http.get(api('/me'), () => new HttpResponse(null, { status: 401 })),
      http.post(api('/auth/refresh'), () => new HttpResponse(null, { status: 401 })),
    );
    renderWithIntl(<DashboardGate>secret data</DashboardGate>, locale);
    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith('/login?next=%2Fcalendar');
    });
    expect(screen.queryByText('secret data')).not.toBeInTheDocument();
  });

  it('offers a retry instead of bouncing to login when the API is down', async () => {
    server.use(http.get(api('/me'), () => new HttpResponse(null, { status: 503 })));
    renderWithIntl(<DashboardGate>x</DashboardGate>, locale);
    expect(await screen.findByRole('alert')).toHaveTextContent(messages.auth.sessionError);
    expect(replace).not.toHaveBeenCalled();
    meIs(adminUser);
    await userEvent.setup().click(screen.getByRole('button', { name: messages.common.retry }));
    expect(await screen.findByText('x')).toBeInTheDocument();
  });
});
