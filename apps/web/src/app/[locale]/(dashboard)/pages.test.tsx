import { describe, expect, it, vi } from 'vitest';

import {
  placeholderMetadata,
  placeholderStaticParams,
  PlaceholderRoute,
} from '@/components/dashboard/placeholder-route';

vi.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: string) => `t:${key}`),
  setRequestLocale: vi.fn(),
}));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

describe('dashboard section pages', () => {
  it('pre-render every locale', () => {
    expect(placeholderStaticParams()).toEqual([{ locale: 'ar' }, { locale: 'en' }]);
  });

  it('title the page and keep it out of search engines', async () => {
    await expect(
      placeholderMetadata('doctors', { params: Promise.resolve({ locale: 'en' }) }),
    ).resolves.toEqual({ title: 't:title', robots: { index: false } });
  });

  it('have no metadata for an unknown locale', async () => {
    await expect(
      placeholderMetadata('doctors', { params: Promise.resolve({ locale: 'xx' }) }),
    ).resolves.toEqual({});
  });

  it('404 an unknown locale', async () => {
    await expect(
      PlaceholderRoute({ route: 'chats', params: Promise.resolve({ locale: 'xx' }) }),
    ).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('render the section for a known locale', async () => {
    const element = await PlaceholderRoute({
      route: 'chats',
      params: Promise.resolve({ locale: 'en' }),
    });
    expect(element.props).toMatchObject({ route: 'chats' });
  });
});
