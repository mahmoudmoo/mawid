import { expect, test } from '../src/fixtures';
import { message } from '../src/support/messages';

test.describe('dashboard demo mode', () => {
  test('"Try the demo as Clinic admin" signs in with one tap and lands on the overview', async ({
    page,
    lang,
    loginPage,
    dashboardPage,
    overviewPage,
    a11y,
  }) => {
    await loginPage.goto();
    await expect(
      page.getByRole('heading', { name: message(lang, 'auth.login.demo.title') }),
    ).toBeVisible();
    await a11y.expectNoSeriousViolations(page);

    await loginPage.demoAdminButton().click();

    await dashboardPage.expectSection('overview');
    await overviewPage.expectLoaded();

    // A real session: it survives a reload.
    await page.reload();
    await dashboardPage.expectSection('overview');
  });
});
