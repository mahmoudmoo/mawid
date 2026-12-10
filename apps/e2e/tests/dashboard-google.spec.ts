import { randomUUID } from 'node:crypto';

import { expect, test } from '../src/fixtures';
import { fakeGoogleToken } from '../src/support/fake-google';

/**
 * "Continue with Google" on the dashboard. Google is never contacted: the page gets a GIS stub
 * and the API runs its test-only verifier (`GOOGLE_TOKEN_VERIFIER=fake`, refused outside
 * `NODE_ENV=test`), so these journeys cover everything from the button to the session cookie.
 */
test.describe('dashboard Google sign-in', () => {
  test('the Google button renders in the page language without a11y violations', async ({
    page,
    lang,
    loginPage,
    a11y,
  }) => {
    await loginPage.goto();
    await expect(loginPage.googleButton()).toBeVisible();
    await expect(loginPage.googleButton()).toHaveAttribute('data-locale', lang);
    await a11y.expectNoSeriousViolations(page);
  });

  test('a clinic admin continues with Google (linked by verified email) and gets the dashboard', async ({
    page,
    lang,
    loginPage,
    dashboardPage,
    seedData,
  }) => {
    await loginPage.goto();
    // One fixed Google account for the seeded admin: both language projects share the database,
    // and a second Google account for the same email would rightly be refused (409).
    await loginPage.signInWithGoogle(
      fakeGoogleToken({
        sub: 'e2e-google-admin',
        email: seedData.admin.email,
        email_verified: true,
        name: 'Clinic Admin',
      }),
    );
    await dashboardPage.expectSection('overview');

    // Cookie session, same as a password sign-in.
    await page.reload();
    await dashboardPage.expectSection('overview');
    await dashboardPage.signOut();
    await expect(page).toHaveURL((url) => url.pathname === `/${lang}/login`);
  });

  test('a new Google user becomes a patient and sees the admins-only page', async ({
    page,
    lang,
    loginPage,
    dashboardPage,
  }) => {
    const id = randomUUID();
    await loginPage.goto();
    await loginPage.signInWithGoogle(
      fakeGoogleToken({
        sub: `e2e-google-${id}`,
        email: `google-${id}@gmail.example`,
        email_verified: true,
        name: 'Google Patient',
      }),
    );
    await expect(page).toHaveURL((url) => url.pathname === `/${lang}/overview`);
    await dashboardPage.expectAdminsOnly();
  });

  test('a rejected Google token shows a localized error and no session', async ({
    page,
    lang,
    loginPage,
  }) => {
    await loginPage.goto();
    await loginPage.signInWithGoogle('forged.google.token');
    await loginPage.expectError('GOOGLE_TOKEN_INVALID');
    await expect(page).toHaveURL((url) => url.pathname === `/${lang}/login`);
  });

  test('an unverified Google email is refused with its own message', async ({ loginPage }) => {
    const id = randomUUID();
    await loginPage.goto();
    await loginPage.signInWithGoogle(
      fakeGoogleToken({
        sub: `e2e-unverified-${id}`,
        email: `unverified-${id}@example.com`,
        email_verified: false,
      }),
    );
    await loginPage.expectError('GOOGLE_EMAIL_UNVERIFIED');
  });
});
