import { expect, type Page } from '@playwright/test';

import type { Language } from '../env';

/**
 * Base class of every page object. Knows the active language so subclasses write
 * `goto('/doctors')` and get `/en/doctors` or `/ar/doctors`, and offers the checks every
 * localized page must pass (document language and direction).
 */
export class BasePage {
  constructor(
    protected readonly page: Page,
    protected readonly lang: Language,
  ) {}

  /** Path below the locale prefix, e.g. `''` for the home page. */
  protected readonly path: string = '';

  async goto(): Promise<void> {
    await this.page.goto(`/${this.lang}${this.path}`);
  }

  async expectLocalized(): Promise<void> {
    const html = this.page.locator('html');
    await expect(html).toHaveAttribute('lang', this.lang);
    await expect(html).toHaveAttribute('dir', this.lang === 'ar' ? 'rtl' : 'ltr');
  }
}
