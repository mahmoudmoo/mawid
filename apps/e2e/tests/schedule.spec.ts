import { expect, test } from '../src/fixtures';

test.describe('doctor schedule', () => {
  test.beforeEach(async ({ loginPage, seedData, dashboardPage }) => {
    await loginPage.goto();
    await loginPage.signIn(seedData.admin.email, seedData.password);
    await dashboardPage.expectSection('overview');
  });

  test('an admin sets weekly hours and blocks a time, and both survive a reload', async ({
    page,
    lang,
    doctorsPage,
    a11y,
  }) => {
    const unique = `${lang}-${Date.now()}`;
    const doctor = {
      nameEn: `Dr. Hours ${unique}`,
      nameAr: `د. مواعيد ${unique}`,
      specialty: 'dent',
      fee: 200,
      visitMinutes: 30,
    } as const;
    const name = doctorsPage.displayName(doctor);

    await doctorsPage.goto();
    await doctorsPage.expectLoaded();
    await doctorsPage.openAddForm();
    await doctorsPage.fillForm(doctor);
    await doctorsPage.saveNew();
    await doctorsPage.expectToast('created');

    const drawer = await doctorsPage.openSchedule(name);
    await doctorsPage.setHours(drawer, lang === 'ar' ? 'الأحد' : 'Sunday', {
      start: '16:00',
      end: '20:00',
    });
    await doctorsPage.blockTime(drawer, {
      dayIndex: 1,
      start: '09:30',
      end: '11:00',
      reason: 'E2E conference',
    });
    await expect(drawer.getByText('E2E conference')).toBeVisible();
    await a11y.expectNoSeriousViolations(page);

    await page.keyboard.press('Escape');
    const row = doctorsPage.row(name);
    await expect(row).toContainText(lang === 'ar' ? '4:00 م – 8:00 م' : '4:00 PM – 8:00 PM');

    await page.reload();
    await expect(doctorsPage.row(name)).toContainText(
      lang === 'ar' ? '4:00 م – 8:00 م' : '4:00 PM – 8:00 PM',
    );
    const again = await doctorsPage.openSchedule(name);
    await expect(again.getByText('E2E conference')).toBeVisible();
  });
});
