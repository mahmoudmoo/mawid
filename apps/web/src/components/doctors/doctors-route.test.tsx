import { describe, expect, it, vi } from 'vitest';

import { DoctorsPage } from './doctors-page';
import { DoctorsRoute } from './doctors-route';

const { setRequestLocale } = vi.hoisted(() => ({
  setRequestLocale: vi.fn<(locale: string) => void>(),
}));
vi.mock('next-intl/server', () => ({ setRequestLocale }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

describe('DoctorsRoute', () => {
  it('renders the page for a known locale', async () => {
    const element = await DoctorsRoute({ params: Promise.resolve({ locale: 'ar' }) });
    expect(element.type).toBe(DoctorsPage);
    expect(setRequestLocale).toHaveBeenCalledWith('ar');
  });

  it('404s an unknown locale', async () => {
    await expect(DoctorsRoute({ params: Promise.resolve({ locale: 'xx' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
  });
});
