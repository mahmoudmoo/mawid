import { expect, type Locator } from '@playwright/test';

import { chooseGoogleAccount, FAKE_GOOGLE_BUTTON } from '../support/fake-google';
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

  /** Clicks the (stubbed) Google button after choosing which Google "account" answers. */
  async signInWithGoogle(token: string): Promise<void> {
    await chooseGoogleAccount(this.page, token);
    await this.googleButton().click();
  }

  /** The "Try the demo as … Clinic admin" button (only present when the API runs in demo mode). */
  demoAdminButton(): Locator {
    return this.page.getByRole('button', { name: message(this.lang, 'auth.login.demo.admin') });
  }

  googleButton(): Locator {
    return this.page.getByRole('button', { name: FAKE_GOOGLE_BUTTON });
  }

  async expectRendered(): Promise<void> {
    await expect(this.page.getByRole('heading', { level: 1 })).toHaveText(
      message(this.lang, 'auth.login.title'),
    );
    await expect(this.page.getByText(message(this.lang, 'auth.login.adminsOnly'))).toBeVisible();
  }

  async expectError(
    key: 'INVALID_CREDENTIALS' | 'GOOGLE_TOKEN_INVALID' | 'GOOGLE_EMAIL_UNVERIFIED',
  ): Promise<void> {
    // Scoped by text: Next.js also keeps an empty role=alert route announcer on every page.
    await expect(this.page.getByText(message(this.lang, `auth.errors.${key}`))).toBeVisible();
  }
}
