import { expect, test } from '../src/fixtures';
import { message } from '../src/support/messages';

test.describe('dashboard overview', () => {
  test('the landing page answers how the clinic is doing, in the project language', async ({
    page,
    lang,
    loginPage,
    dashboardPage,
    overviewPage,
    seedData,
    a11y,
  }) => {
    await loginPage.goto();
    await loginPage.signIn(seedData.admin.email, seedData.password);
    await dashboardPage.expectSection('overview');
    await overviewPage.expectLocalized();
    await overviewPage.expectLoaded();

    // Seven bars when the week has bookings, the empty state in their place when it has none:
    // either is valid for a database other journeys write to, but one of them must be there.
    await expect(
      overviewPage.chart().or(page.getByText(message(lang, 'overview.chart.emptyTitle'))),
    ).toBeVisible();

    await a11y.expectNoSeriousViolations(page);
  });
});
