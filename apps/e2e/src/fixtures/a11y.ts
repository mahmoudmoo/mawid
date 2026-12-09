import { AxeBuilder } from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

export interface A11y {
  /** Fails with a readable list when the page has serious or critical WCAG A/AA violations. */
  expectNoSeriousViolations(page: Page): Promise<void>;
}

export const a11y: A11y = {
  async expectNoSeriousViolations(page) {
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    const blocking = violations
      .filter((violation) => violation.impact === 'serious' || violation.impact === 'critical')
      .map((violation) => `${violation.impact}: ${violation.id} (${violation.nodes.length} nodes)`);
    expect(blocking, `axe violations on ${page.url()}`).toEqual([]);
  },
};
