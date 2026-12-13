import { describe, expect, it, vi } from 'vitest';

import { ChatsPage } from './chats-page';
import { ChatsRoute } from './chats-route';

const { setRequestLocale } = vi.hoisted(() => ({
  setRequestLocale: vi.fn<(locale: string) => void>(),
}));
vi.mock('next-intl/server', () => ({ setRequestLocale }));
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NEXT_NOT_FOUND');
  },
}));

describe('ChatsRoute', () => {
  it('renders the page for a known locale', async () => {
    const element = await ChatsRoute({ params: Promise.resolve({ locale: 'ar' }) });
    expect(element.type).toBe(ChatsPage);
    expect(setRequestLocale).toHaveBeenCalledWith('ar');
  });

  it('404s an unknown locale', async () => {
    await expect(ChatsRoute({ params: Promise.resolve({ locale: 'xx' }) })).rejects.toThrow(
      'NEXT_NOT_FOUND',
    );
  });
});
