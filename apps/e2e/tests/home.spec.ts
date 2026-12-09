import { expect, test } from '../src/fixtures';

test.describe('home page', () => {
  test.beforeEach(async ({ homePage }) => {
    await homePage.goto();
  });

  test('renders in the project language with the right direction', async ({ homePage }) => {
    await homePage.expectRendered();
    await homePage.expectLocalized();
  });

  test('has no serious or critical accessibility violations', async ({ page, a11y }) => {
    await a11y.expectNoSeriousViolations(page);
  });

  test('the language switcher flips language and direction', async ({ page, homePage, lang }) => {
    await homePage.switchLanguage();
    const other = lang === 'ar' ? 'en' : 'ar';
    await expect(page).toHaveURL((url) => url.pathname === `/${other}`);
    await expect(page.locator('html')).toHaveAttribute('dir', other === 'ar' ? 'rtl' : 'ltr');
  });
});
