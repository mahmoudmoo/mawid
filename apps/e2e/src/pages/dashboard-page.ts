import { expect } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

export type Section = 'overview' | 'calendar' | 'doctors' | 'chats';

/** The clinic-admin shell: sidebar navigation and the section pages inside it. */
export class DashboardPage extends BasePage {
  async expectSection(section: Section): Promise<void> {
    await expect(this.page).toHaveURL((url) => url.pathname === `/${this.lang}/${section}`);
    await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(
      message(this.lang, `dashboard.pages.${section}.title`),
    );
    await expect(
      this.page.getByRole('link', { name: message(this.lang, `dashboard.nav.${section}`) }),
    ).toHaveAttribute('aria-current', 'page');
  }

  async openSection(section: Section): Promise<void> {
    await this.page
      .getByRole('link', { name: message(this.lang, `dashboard.nav.${section}`) })
      .click();
  }

  async signOut(): Promise<void> {
    await this.page.getByRole('button', { name: message(this.lang, 'auth.signOut') }).click();
  }

  async expectAdminsOnly(): Promise<void> {
    await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(
      message(this.lang, 'auth.notAdmin.title'),
    );
    await expect(this.page.getByRole('navigation')).toHaveCount(0);
  }
}
