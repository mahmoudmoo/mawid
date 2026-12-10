import { sessionModeOf } from './session-mode';

const req = (headers: Record<string, string>) => ({
  get: (name: string) => headers[name.toLowerCase()],
});

describe('sessionModeOf', () => {
  it.each(['mobile', 'Mobile', ' MOBILE '])('selects bearer mode for X-Client %j', (value) => {
    expect(sessionModeOf(req({ 'x-client': value }) as never)).toBe('mobile');
  });

  it.each([{}, { 'x-client': 'web' }, { 'x-client': 'mobile-ish' }])(
    'defaults to cookie mode for %o',
    (headers) => {
      expect(sessionModeOf(req(headers) as never)).toBe('web');
    },
  );
});
