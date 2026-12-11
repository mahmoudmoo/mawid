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

  private schedule(path: string): string {
    return message(this.lang, `schedule.${path}`);
  }

  /** Opens the schedule drawer (weekly hours + time off) of the doctor shown as `name`. */
  async openSchedule(name: string): Promise<Locator> {
    await this.page
      .getByRole('button', { name: this.schedule('openLabel').replace('{name}', name) })
      .click();
    const drawer = this.page.getByRole('dialog');
    await expect(drawer.getByRole('heading', { name: this.schedule('hours.title') })).toBeVisible();
    return drawer;
  }

  /** Gives the doctor one range on `weekday` (0 = Sunday); the labels name the day in the UI language. */
  async setHours(
    drawer: Locator,
    dayName: string,
    range: { start: string; end: string },
  ): Promise<void> {
    await drawer
      .getByRole('button', { name: this.schedule('hours.addLabel').replace('{day}', dayName) })
      .click();
    await drawer
      .getByLabel(this.schedule('hours.fromLabel').replace('{day}', dayName))
      .selectOption(range.start);
    await drawer
      .getByLabel(this.schedule('hours.toLabel').replace('{day}', dayName))
      .selectOption(range.end);
    await drawer.getByRole('button', { name: this.schedule('hours.save'), exact: true }).click();
    await expect(this.page.getByText(this.schedule('hours.saved'))).toBeVisible();
  }

  async blockTime(
    drawer: Locator,
    block: { dayIndex: number; start: string; end: string; reason: string },
  ): Promise<void> {
    await drawer
      .getByLabel(this.schedule('timeOff.day'), { exact: true })
      .selectOption({ index: block.dayIndex });
    await drawer
      .getByLabel(this.schedule('timeOff.from'), { exact: true })
      .selectOption(block.start);
    await drawer.getByLabel(this.schedule('timeOff.to'), { exact: true }).selectOption(block.end);
    await drawer.getByRole('textbox').fill(block.reason);
    await drawer.getByRole('button', { name: this.schedule('timeOff.block') }).click();
    await expect(this.page.getByText(this.schedule('timeOff.blocked'))).toBeVisible();
  }

  acceptingLabel(on: boolean): string {
    return this.text(on ? 'acceptingOn' : 'acceptingOff');
  }
}
