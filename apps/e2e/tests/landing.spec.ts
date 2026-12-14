import { expect, test } from '../src/fixtures';
import { message } from '../src/support/messages';

test.describe('landing page', () => {
  test.beforeEach(async ({ homePage }) => {
    await homePage.goto();
  });

  test('shows the pitch, the three features and the stack', async ({ page, lang }) => {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(message(lang, 'home.title'));
    for (const key of ['book', 'assistant', 'noDouble']) {
      await expect(
        page.getByRole('heading', { level: 3, name: message(lang, `home.features.${key}.title`) }),
      ).toBeVisible();
    }
    await expect(
      page.getByRole('heading', { name: message(lang, 'home.stack.title') }),
    ).toBeVisible();
    await expect(page.getByText('NestJS')).toBeVisible();
  });

  test('every screenshot is served as an image', async ({ page }) => {
    const images = page.locator('main img');
    const count = await images.count();
    expect(count).toBeGreaterThanOrEqual(5);
    for (let index = 0; index < count; index += 1) {
      const src = await images.nth(index).getAttribute('src');
      const response = await page.request.get(src ?? '');
      expect(response.status(), `image ${src ?? ''}`).toBe(200);
      expect(response.headers()['content-type']).toMatch(/^image\//);
    }
  });

  test('the call-to-action links point at the demos, and the internal ones resolve', async ({
    page,
    lang,
  }) => {
    const web = page.getByRole('link', { name: message(lang, 'home.hero.tryWeb') });
    await expect(web).toHaveAttribute('href', 'https://mawid-mobile.vercel.app');
    await expect(web).toHaveAttribute('target', '_blank');
    await expect(web).toHaveAttribute('rel', /noopener/);

    await expect(
      page.getByRole('link', { name: message(lang, 'home.hero.downloadApk') }),
    ).toHaveAttribute(
      'href',
      'https://github.com/mahmoudmoo/mawid/releases/download/latest/mawid.apk',
    );
    await expect(page.getByRole('link', { name: /GitHub/ })).toHaveAttribute(
      'href',
      'https://github.com/mahmoudmoo/mawid',
    );

    const dashboard = page.getByRole('link', {
      name: message(lang, 'home.hero.dashboard'),
      exact: true,
    });
    await expect(dashboard).toHaveAttribute('href', `/${lang}/login`);
    const response = await page.request.get(`/${lang}/login`);
    expect(response.status()).toBe(200);
    await dashboard.click();
    await expect(page).toHaveURL((url) => url.pathname === `/${lang}/login`);
  });

  test('has no serious or critical accessibility violations', async ({ page, a11y }) => {
    await a11y.expectNoSeriousViolations(page);
  });

  test('declares hreflang alternates and a per-locale Open Graph image', async ({ page, lang }) => {
    await expect(page.locator('link[rel="alternate"][hreflang="ar"]')).toHaveCount(1);
    await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveCount(1);
    await expect(page.locator('link[rel="alternate"][hreflang="x-default"]')).toHaveCount(1);
    const canonical = await page.locator('link[rel="canonical"]').getAttribute('href');
    expect(canonical?.endsWith(`/${lang}`)).toBe(true);
    const ogImage = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(ogImage).toContain(`/${lang}/opengraph-image`);
    const response = await page.request.get(new URL(ogImage ?? '').pathname);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toBe('image/png');
  });
});

test.describe('crawler files', () => {
  test('sitemap.xml lists both languages and robots.txt points at it', async ({ request }) => {
    const sitemap = await request.get('/sitemap.xml');
    expect(sitemap.status()).toBe(200);
    const xml = await sitemap.text();
    expect(xml).toContain('/en</loc>');
    expect(xml).toContain('/ar</loc>');
    const robots = await request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    expect(await robots.text()).toContain('Sitemap:');
  });
});
