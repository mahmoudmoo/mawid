import { expect } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

/** The bilingual placeholder home (`/[locale]`). */
export class HomePage extends BasePage {
  async expectRendered(): Promise<void> {
    await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(
      message(this.lang, 'home.title'),
    );
    await expect(this.page).toHaveTitle(message(this.lang, 'home.meta.title'));
  }

  /** The switcher shows the *other* language's own name. */
  async switchLanguage(): Promise<void> {
    const targetName = this.lang === 'ar' ? 'English' : 'العربية';
    await this.page.getByRole('button', { name: targetName }).click();
  }
}
