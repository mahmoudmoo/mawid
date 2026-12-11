import { describe, expect, it, vi } from 'vitest';

import * as calendar from './calendar/page';
import * as chats from './chats/page';
import * as doctors from './doctors/page';
import * as overview from './overview/page';

vi.mock('next-intl/server', () => ({
  getTranslations: () => Promise.resolve((key: string) => `t:${key}`),
  setRequestLocale: vi.fn(),
}));
vi.mock('next/navigation', () => ({ notFound: vi.fn() }));

describe.each([
  ['overview', overview],
  ['chats', chats],
] as const)('%s page', (route, page) => {
  const params = Promise.resolve({ locale: 'en' });

  it('exports static params, metadata and a page of its own section', async () => {
    expect(page.generateStaticParams()).toHaveLength(2);
    await expect(page.generateMetadata({ params })).resolves.toMatchObject({ title: 't:title' });
    expect(page.default({ params }).props).toMatchObject({ route });
  });
});

describe.each([
  ['doctors', doctors],
  ['calendar', calendar],
])('%s page with its own route', (_name, page) => {
  const params = Promise.resolve({ locale: 'en' });

  it('exports static params, metadata and renders its route', async () => {
    expect(page.generateStaticParams()).toHaveLength(2);
    await expect(page.generateMetadata({ params })).resolves.toMatchObject({ title: 't:title' });
    expect(page.default({ params }).props).toMatchObject({ params });
  });
});
