import { describe, expect, it, vi } from 'vitest';

import LoginPage, { generateMetadata, generateStaticParams } from './page';

vi.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: string) => `t:${key}`),
  setRequestLocale: vi.fn(),
}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

describe('login page', () => {
  it('pre-renders every locale', () => {
    expect(generateStaticParams()).toEqual([{ locale: 'ar' }, { locale: 'en' }]);
  });

  it('is titled and kept out of search engines', async () => {
    await expect(generateMetadata({ params: Promise.resolve({ locale: 'en' }) })).resolves.toEqual({
      title: { absolute: 't:loginTitle' },
      robots: { index: false, follow: false },
    });
  });

  it('has no metadata for an unknown locale', async () => {
    await expect(generateMetadata({ params: Promise.resolve({ locale: 'xx' }) })).resolves.toEqual(
      {},
    );
  });

  it('404s an unknown locale and renders a known one', async () => {
    await expect(LoginPage({ params: Promise.resolve({ locale: 'xx' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
    await expect(LoginPage({ params: Promise.resolve({ locale: 'ar' }) })).resolves.toBeTruthy();
  });
});
