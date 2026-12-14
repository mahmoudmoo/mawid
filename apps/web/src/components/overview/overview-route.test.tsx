import { describe, expect, it, vi } from 'vitest';

import { OverviewPage } from './overview-page';
import { OverviewRoute } from './overview-route';

const { setRequestLocale } = vi.hoisted(() => ({
  setRequestLocale: vi.fn<(locale: string) => void>(),
}));
vi.mock('next-intl/server', () => ({ setRequestLocale }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

describe('OverviewRoute', () => {
  it('renders the page for a known locale', async () => {
    const element = await OverviewRoute({ params: Promise.resolve({ locale: 'ar' }) });
    expect(element.type).toBe(OverviewPage);
    expect(setRequestLocale).toHaveBeenCalledWith('ar');
  });

  it('404s an unknown locale', async () => {
    await expect(OverviewRoute({ params: Promise.resolve({ locale: 'xx' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
  });
});
