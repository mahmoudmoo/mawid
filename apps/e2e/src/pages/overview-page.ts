import { expect, type Locator } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

/** The dashboard's Overview page (`/[locale]/overview`). */
export class OverviewPage extends BasePage {
  protected override readonly path = '/overview';

  private text(path: string): string {
    return message(this.lang, `overview.${path}`);
  }

  /** Every card and panel of the landing page is on screen once the numbers have loaded. */
  async expectLoaded(): Promise<void> {
    for (const label of ['bookings', 'assistant', 'noShow', 'topDoctor']) {
      await expect(this.page.getByText(this.text(`stats.${label}`), { exact: true })).toBeVisible();
    }
    await expect(
      this.page.getByRole('heading', { name: this.text('today.title'), level: 2 }),
    ).toBeVisible();
    await expect(
      this.page.getByRole('heading', { name: this.text('chart.title'), level: 2 }),
    ).toBeVisible();
    await expect(
      this.page.getByRole('heading', { name: this.text('topics.title'), level: 2 }),
    ).toBeVisible();
  }

  /** The bar chart's single accessible figure (absent while the week has no bookings). */
  chart(): Locator {
    return this.page.getByRole('img', { name: /\d/ });
  }
}
