import { expect, type Locator } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

/** The dashboard's Calendar page (`/[locale]/calendar`): the clinic's day grid. */
export class CalendarPage extends BasePage {
  protected override readonly path = '/calendar';

  private text(path: string): string {
    return message(this.lang, `calendar.${path}`);
  }

  async expectLoaded(): Promise<void> {
    await expect(this.page.getByRole('table')).toBeVisible();
  }

  async openDate(date: string): Promise<void> {
    await this.page.getByLabel(this.text('nav.pickDate')).fill(date);
    await expect(this.page.getByLabel(this.text('nav.pickDate'))).toHaveValue(date);
    await this.expectLoaded();
  }

  /** The free cells ("+ Add") of the grid. */
  freeCells(): Locator {
    return this.page.locator('button[data-state="free"]');
  }

  /** The booked cell showing `patient`. */
  bookedCell(patient: string): Locator {
    return this.page.locator('button[data-source]').filter({ hasText: patient });
  }

  async addPhoneBooking(cell: Locator, patient: { name: string; phone: string }): Promise<void> {
    await cell.click();
    const panel = this.page.getByRole('dialog', { name: this.text('add.title') });
    await panel.getByLabel(this.text('add.patientName'), { exact: false }).fill(patient.name);
    await panel.getByLabel(this.text('add.patientPhone'), { exact: false }).fill(patient.phone);
    await panel.getByRole('button', { name: this.text('add.save') }).click();
    await expect(this.page.getByText(this.text('toast.added'))).toBeVisible();
  }

  async cancelBooking(cell: Locator): Promise<void> {
    await cell.click();
    const panel = this.page.getByRole('dialog', { name: this.text('details.title') });
    await panel.getByRole('button', { name: this.text('details.cancel') }).click();
    await this.page
      .getByRole('dialog', { name: this.text('cancelDialog.title') })
      .getByRole('button', { name: this.text('cancelDialog.confirm') })
      .click();
    await expect(this.page.getByText(this.text('toast.cancelled'))).toBeVisible();
  }
}
