import { expect, type Locator } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

export interface NewDoctor {
  nameEn: string;
  nameAr: string;
  specialty: 'dent' | 'derm' | 'peds' | 'ortho';
  fee: number;
  visitMinutes: number;
}

/** The dashboard's Doctors page (`/[locale]/doctors`). */
export class DoctorsPage extends BasePage {
  protected override readonly path = '/doctors';

  private text(path: string): string {
    return message(this.lang, `doctors.${path}`);
  }

  /** The table row of the doctor shown under `name` (the name in the current language). */
  row(name: string): Locator {
    return this.page.getByRole('row').filter({ hasText: name });
  }

  displayName(doctor: Pick<NewDoctor, 'nameEn' | 'nameAr'>): string {
    return this.lang === 'ar' ? doctor.nameAr : doctor.nameEn;
  }

  async expectLoaded(): Promise<void> {
    await expect(this.page.getByRole('table')).toBeVisible();
  }

  async openAddForm(): Promise<void> {
    await this.page.getByRole('button', { name: this.text('add'), exact: true }).click();
  }

  /** Fills the open add form. Labels end in the required marker, so they match by prefix. */
  async fillForm(doctor: NewDoctor): Promise<void> {
    const field = (label: string) => this.page.getByLabel(label, { exact: false });
    await field(this.text('form.nameEn')).fill(doctor.nameEn);
    await field(this.text('form.nameAr')).fill(doctor.nameAr);
    await field(this.text('form.specialty')).selectOption(doctor.specialty);
    await field(this.text('form.fee')).fill(String(doctor.fee));
    await field(this.text('form.visitMinutes')).selectOption(String(doctor.visitMinutes));
  }

  async saveNew(): Promise<void> {
    await this.page.getByRole('button', { name: this.text('form.create') }).click();
  }

  async expectValidationErrors(): Promise<void> {
    await expect(this.page.getByText(this.text('errors.feeInvalid'))).toBeVisible();
    await expect(this.page.getByText(this.text('errors.specialtyInvalid'))).toBeVisible();
  }

  toggle(name: string): Locator {
    return this.page.getByRole('switch', {
      name: this.text('toggleLabel').replace('{name}', name),
    });
  }

  async linkLogin(name: string, email: string): Promise<void> {
    await this.page
      .getByRole('button', { name: this.text('linkLabel').replace('{name}', name) })
      .click();
    const dialog = this.page.getByRole('dialog', { name: this.text('linkDialog.title') });
    await dialog.getByLabel(this.text('linkDialog.email'), { exact: false }).fill(email);
    await dialog.getByRole('button', { name: this.text('linkDialog.continue') }).click();
    await this.page
      .getByRole('dialog')
      .getByRole('button', { name: this.text('linkDialog.confirm') })
      .click();
  }

  async expectToast(key: 'created' | 'updated' | 'linked'): Promise<void> {
    await expect(this.page.getByText(this.text(`toast.${key}`))).toBeVisible();
  }

  acceptingLabel(on: boolean): string {
    return this.text(on ? 'acceptingOn' : 'acceptingOff');
  }
}
