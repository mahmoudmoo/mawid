import { expect, test } from '../src/fixtures';

test.describe('dashboard sign-in', () => {
  test('login page renders in the project language and has no serious a11y violations', async ({
    page,
    loginPage,
    a11y,
  }) => {
    await loginPage.goto();
    await loginPage.expectLocalized();
    await loginPage.expectRendered();
    await a11y.expectNoSeriousViolations(page);
  });

  test('a clinic admin signs in, lands on the overview and can navigate and sign out', async ({
    page,
    lang,
    loginPage,
    dashboardPage,
    seedData,
    a11y,
  }) => {
    await loginPage.goto();
    await loginPage.signIn(seedData.admin.email, seedData.password);
    await dashboardPage.expectSection('overview');
    await a11y.expectNoSeriousViolations(page);

    await dashboardPage.openSection('doctors');
    await dashboardPage.expectSection('doctors');

    // The session survives a reload (cookie mode).
    await page.reload();
    await dashboardPage.expectSection('doctors');

    await dashboardPage.signOut();
    await expect(page).toHaveURL((url) => url.pathname === `/${lang}/login`);

    // After sign-out the dashboard is closed again.
    await page.goto(`/${lang}/calendar`);
    await expect(page).toHaveURL(`/${lang}/login?next=%2Fcalendar`);
  });

  test('wrong password shows an error and stays on the login page', async ({
    page,
    lang,
    loginPage,
    seedData,
  }) => {
    await loginPage.goto();
    await loginPage.signIn(seedData.admin.email, 'definitely-not-the-password');
    await loginPage.expectError('INVALID_CREDENTIALS');
    await expect(page).toHaveURL((url) => url.pathname === `/${lang}/login`);
  });

  test('a patient account sees the admins-only page and no dashboard', async ({
    page,
    lang,
    loginPage,
    dashboardPage,
    seedData,
    a11y,
  }) => {
    await loginPage.goto();
    await loginPage.signIn(seedData.patient.email, seedData.password);
    // Sign-in sends every role to the overview; the gate there turns a patient away.
    await expect(page).toHaveURL((url) => url.pathname === `/${lang}/overview`);
    await dashboardPage.expectAdminsOnly();
    await a11y.expectNoSeriousViolations(page);
  });

  test('an unauthenticated visitor of a dashboard page is sent to the login page', async ({
    page,
    lang,
  }) => {
    await page.goto(`/${lang}/calendar`);
    await expect(page).toHaveURL(`/${lang}/login?next=%2Fcalendar`);
  });

  test('after signing in the visitor returns to the page they asked for', async ({
    page,
    lang,
    loginPage,
    dashboardPage,
    seedData,
  }) => {
    await page.goto(`/${lang}/calendar`);
    await loginPage.signIn(seedData.admin.email, seedData.password);
    await dashboardPage.expectSection('calendar');
  });
});
