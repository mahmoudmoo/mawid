import { expect } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

/** The dashboard sign-in page (`/[locale]/login`). */
export class LoginPage extends BasePage {
  protected override readonly path = '/login';

  async signIn(email: string, password: string): Promise<void> {
    await this.page.getByLabel(message(this.lang, 'auth.login.email')).fill(email);
    await this.page.getByLabel(message(this.lang, 'auth.login.password')).fill(password);
    await this.page.getByRole('button', { name: message(this.lang, 'auth.login.submit') }).click();
  }

  async expectRendered(): Promise<void> {
    await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(
      message(this.lang, 'auth.login.title'),
    );
    await expect(this.page.getByText(message(this.lang, 'auth.login.adminsOnly'))).toBeVisible();
  }

  async expectError(key: 'INVALID_CREDENTIALS'): Promise<void> {
    // Scoped by text: Next.js also keeps an empty role=alert route announcer on every page.
    await expect(this.page.getByText(message(this.lang, `auth.errors.${key}`))).toBeVisible();
  }
}
