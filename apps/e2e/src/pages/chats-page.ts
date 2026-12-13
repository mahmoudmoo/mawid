import { expect, type Locator } from '@playwright/test';

import { message } from '../support/messages';
import { BasePage } from './base-page';

/** The dashboard's Assistant chats page (`/[locale]/chats`). */
export class ChatsPage extends BasePage {
  protected override readonly path = '/chats';

  private text(path: string): string {
    return message(this.lang, `chats.${path}`);
  }

  outcomeLabel(outcome: 'booked' | 'cancelled' | 'rescheduled' | 'answered' | 'no_slot'): string {
    return this.text(`outcome.${outcome}`);
  }

  /** The list entry of the conversation with `patientName`. */
  entry(patientName: string): Locator {
    return this.page.getByRole('listitem').filter({ hasText: patientName });
  }

  async expectLoaded(): Promise<void> {
    await expect(this.page.getByRole('list', { name: this.text('listLabel') })).toBeVisible();
  }

  async filterBy(outcome: 'booked' | 'cancelled'): Promise<void> {
    await this.page
      .getByRole('group', { name: this.text('filterLabel') })
      .getByRole('button', { name: this.outcomeLabel(outcome), exact: true })
      .click();
  }

  transcript(patientName: string): Locator {
    return this.page.getByRole('region', {
      name: this.text('transcriptLabel').replace('{name}', patientName),
    });
  }
}
