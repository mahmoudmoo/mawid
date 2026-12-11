import { expect, test } from '../src/fixtures';

/** A clinic day far enough ahead to be fully in the future, never a Friday (the demo clinic is closed). */
function openDay(): string {
  const date = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000);
  if (date.getUTCDay() === 5) date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
}

test.describe('clinic calendar', () => {
  test.beforeEach(async ({ loginPage, seedData, dashboardPage }) => {
    await loginPage.goto();
    await loginPage.signIn(seedData.admin.email, seedData.password);
    await dashboardPage.expectSection('overview');
  });

  test('an admin adds a phone booking, opens it and cancels it', async ({
    page,
    lang,
    calendarPage,
    a11y,
  }) => {
    const patient = {
      name: `Phone Caller ${lang}-${Date.now()}`,
      phone: `+20 100 ${String(Date.now()).slice(-7)}`,
    };
    await calendarPage.goto();
    await calendarPage.expectLocalized();
    await calendarPage.openDate(openDay());

    // The two language projects share one database: take opposite ends of the grid.
    const free = calendarPage.freeCells();
    const cell = lang === 'en' ? free.first() : free.last();
    await calendarPage.addPhoneBooking(cell, patient);

    const booked = calendarPage.bookedCell(patient.name);
    await expect(booked).toBeVisible();
    await expect(booked).toHaveAttribute('data-source', 'PHONE');
    await a11y.expectNoSeriousViolations(page);

    await calendarPage.cancelBooking(booked);
    await expect(calendarPage.bookedCell(patient.name)).toHaveCount(0);
  });
});
