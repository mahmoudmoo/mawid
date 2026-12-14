import { test as base, expect } from '@playwright/test';

import { E2E, type Language } from '../env';
import { CalendarPage } from '../pages/calendar-page';
import { ChatsPage } from '../pages/chats-page';
import { DashboardPage } from '../pages/dashboard-page';
import { DoctorsPage } from '../pages/doctors-page';
import { HomePage } from '../pages/home-page';
import { LoginPage } from '../pages/login-page';
import { OverviewPage } from '../pages/overview-page';
import { stubGoogleIdentity } from '../support/fake-google';
import { a11y, type A11y } from './a11y';
import { ApiClient } from './api-client';
import { seedData, type SeedData } from './seed-data';

interface Fixtures {
  apiClient: ApiClient;
  seedData: SeedData;
  a11y: A11y;
  homePage: HomePage;
  loginPage: LoginPage;
  dashboardPage: DashboardPage;
  doctorsPage: DoctorsPage;
  calendarPage: CalendarPage;
  chatsPage: ChatsPage;
  overviewPage: OverviewPage;
}

export interface Options {
  /** Set per Playwright project (`en`, `ar`); journeys run once in each language. */
  lang: Language;
}

/**
 * The `test` every spec imports: Playwright's own plus `apiClient`, `seedData`, `a11y` and page
 * objects. Add a page object here when a new page gets its first journey.
 */
export const test = base.extend<Fixtures & Options>({
  lang: ['en', { option: true }],
  // Every page gets the Google Identity Services stub: no journey may reach Google.
  page: async ({ page }, use) => {
    await stubGoogleIdentity(page);
    await use(page);
  },
  apiClient: async ({ playwright }, use) => {
    const context = await playwright.request.newContext({
      baseURL: E2E.apiUrl,
      extraHTTPHeaders: { accept: 'application/json' },
    });
    await use(new ApiClient(context));
    await context.dispose();
  },
  // Playwright reads the fixture dependencies from this destructuring pattern; none are needed.
  // eslint-disable-next-line no-empty-pattern
  seedData: async ({}, use) => {
    await use(seedData);
  },
  // eslint-disable-next-line no-empty-pattern
  a11y: async ({}, use) => {
    await use(a11y);
  },
  homePage: async ({ page, lang }, use) => {
    await use(new HomePage(page, lang));
  },
  loginPage: async ({ page, lang }, use) => {
    await use(new LoginPage(page, lang));
  },
  dashboardPage: async ({ page, lang }, use) => {
    await use(new DashboardPage(page, lang));
  },
  calendarPage: async ({ page, lang }, use) => {
    await use(new CalendarPage(page, lang));
  },
  chatsPage: async ({ page, lang }, use) => {
    await use(new ChatsPage(page, lang));
  },
  overviewPage: async ({ page, lang }, use) => {
    await use(new OverviewPage(page, lang));
  },
  doctorsPage: async ({ page, lang }, use) => {
    await use(new DoctorsPage(page, lang));
  },
});

export { expect };
