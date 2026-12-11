import { expect, test } from '../src/fixtures';

test.describe('doctors management', () => {
  test.beforeEach(async ({ loginPage, seedData, dashboardPage }) => {
    await loginPage.goto();
    await loginPage.signIn(seedData.admin.email, seedData.password);
    await dashboardPage.expectSection('overview');
  });

  test('the doctors page lists the seeded doctors and has no serious a11y violations', async ({
    page,
    lang,
    doctorsPage,
    dashboardPage,
    seedData,
    a11y,
  }) => {
    await dashboardPage.openSection('doctors');
    await dashboardPage.expectSection('doctors');
    await doctorsPage.expectLoaded();

    const ahmed = doctorsPage.row(lang === 'ar' ? 'د. أحمد سمير' : 'Dr. Ahmed Samir');
    await expect(ahmed).toBeVisible();
    // The seeded doctor login is already linked, so it cannot be linked again from here.
    await expect(ahmed).toContainText(seedData.doctor.email);
    await a11y.expectNoSeriousViolations(page);
  });

  test('an admin adds a doctor, toggles accepting off and on, and links a login', async ({
    page,
    apiClient,
    doctorsPage,
    a11y,
    lang,
  }) => {
    const unique = `${lang}-${Date.now()}`;
    const doctor = {
      nameEn: `Dr. E2E ${unique}`,
      nameAr: `د. اختبار ${unique}`,
      specialty: 'derm',
      fee: 275,
      visitMinutes: 45,
    } as const;
    const email = `e2e-doctor-${unique}@mawid.example`;
    const signup = await apiClient.post(
      '/auth/signup',
      { fullName: 'E2E Doctor Login', email, password: 'e2e-password-1', locale: lang },
      { 'x-client': 'mobile' },
    );
    expect(signup.status).toBe(201);

    await doctorsPage.goto();
    await doctorsPage.expectLoaded();

    // Validation first: an empty form shows the errors and sends nothing.
    await doctorsPage.openAddForm();
    await doctorsPage.saveNew();
    await doctorsPage.expectValidationErrors();
    await a11y.expectNoSeriousViolations(page);

    await doctorsPage.fillForm(doctor);
    await doctorsPage.saveNew();
    await doctorsPage.expectToast('created');
    const row = doctorsPage.row(doctorsPage.displayName(doctor));
    await expect(row).toBeVisible();
    await expect(row).toContainText('275');
    await expect(row).toContainText('45');

    // Accepting bookings: off, survives a reload, then on again.
    const name = doctorsPage.displayName(doctor);
    await expect(doctorsPage.toggle(name)).toBeChecked();
    await doctorsPage.toggle(name).click();
    await expect(doctorsPage.toggle(name)).not.toBeChecked();
    await expect(row).toContainText(doctorsPage.acceptingLabel(false));
    await page.reload();
    await expect(doctorsPage.toggle(name)).not.toBeChecked();
    await doctorsPage.toggle(name).click();
    await expect(doctorsPage.toggle(name)).toBeChecked();
    await expect(row).toContainText(doctorsPage.acceptingLabel(true));

    // Link the (freshly signed up) patient account as this doctor's login.
    await doctorsPage.linkLogin(name, email);
    await doctorsPage.expectToast('linked');
    await expect(row).toContainText(email);
    await a11y.expectNoSeriousViolations(page);
  });
});
