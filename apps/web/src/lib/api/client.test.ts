import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';

import { server } from '@/test/msw/server';

import { apiFetch, ApiRequestError } from './client';

const url = (path: string) => `${globalThis.location.origin}/api${path}`;

describe('apiFetch', () => {
  it('returns the parsed body of a successful call', async () => {
    server.use(http.get(url('/thing'), () => HttpResponse.json({ ok: true })));
    await expect(apiFetch('/thing')).resolves.toEqual({ ok: true });
  });

  it('sends a JSON body with the right header', async () => {
    let received: unknown;
    let contentType: string | null = null;
    server.use(
      http.post(url('/thing'), async ({ request }) => {
        contentType = request.headers.get('content-type');
        received = await request.json();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    await expect(apiFetch('/thing', { method: 'POST', body: { a: 1 } })).resolves.toBeUndefined();
    expect(received).toEqual({ a: 1 });
    expect(contentType).toBe('application/json');
  });

  it('throws an ApiRequestError carrying the status and the API error code', async () => {
    server.use(
      http.get(url('/thing'), () =>
        HttpResponse.json(
          { error: { code: 'FORBIDDEN', message: 'no', requestId: 'r1' } },
          { status: 403 },
        ),
      ),
    );
    await expect(apiFetch('/thing')).rejects.toMatchObject({
      name: 'ApiRequestError',
      status: 403,
      code: 'FORBIDDEN',
    });
  });

  it('uses UNKNOWN when the error body is not the API shape', async () => {
    server.use(http.get(url('/thing'), () => new HttpResponse('<html>', { status: 502 })));
    const error = await apiFetch('/thing').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiRequestError);
    expect(error).toMatchObject({ status: 502, code: 'UNKNOWN' });
  });

  it('refreshes the session once on 401 and retries', async () => {
    let calls = 0;
    let refreshes = 0;
    server.use(
      http.get(url('/thing'), () =>
        ++calls === 1 ? new HttpResponse(null, { status: 401 }) : HttpResponse.json({ n: calls }),
      ),
      http.post(url('/auth/refresh'), () => {
        refreshes += 1;
        return HttpResponse.json({});
      }),
    );
    await expect(apiFetch('/thing')).resolves.toEqual({ n: 2 });
    expect(refreshes).toBe(1);
  });

  it('shares one refresh between parallel 401s', async () => {
    let refreshes = 0;
    const fresh = new Set<string>();
    server.use(
      http.get(url('/a'), () =>
        fresh.has('a')
          ? HttpResponse.json({})
          : (fresh.add('a'), new HttpResponse(null, { status: 401 })),
      ),
      http.get(url('/b'), () =>
        fresh.has('b')
          ? HttpResponse.json({})
          : (fresh.add('b'), new HttpResponse(null, { status: 401 })),
      ),
      http.post(url('/auth/refresh'), async () => {
        refreshes += 1;
        await new Promise((resolve) => setTimeout(resolve, 20));
        return HttpResponse.json({});
      }),
    );
    await Promise.all([apiFetch('/a'), apiFetch('/b')]);
    expect(refreshes).toBe(1);
  });

  it('gives up with the 401 when the refresh fails', async () => {
    server.use(
      http.get(url('/thing'), () => new HttpResponse(null, { status: 401 })),
      http.post(url('/auth/refresh'), () => new HttpResponse(null, { status: 401 })),
    );
    await expect(apiFetch('/thing')).rejects.toMatchObject({ status: 401 });
  });

  it('treats a network failure during refresh as a failed refresh', async () => {
    server.use(
      http.get(url('/thing'), () => new HttpResponse(null, { status: 401 })),
      http.post(url('/auth/refresh'), () => HttpResponse.error()),
    );
    await expect(apiFetch('/thing')).rejects.toMatchObject({ status: 401 });
  });

  it('never refreshes for auth endpoints (a 401 there is the real answer)', async () => {
    let refreshes = 0;
    server.use(
      http.post(url('/auth/login'), () =>
        HttpResponse.json(
          { error: { code: 'INVALID_CREDENTIALS', message: 'x', requestId: 'r' } },
          { status: 401 },
        ),
      ),
      http.post(url('/auth/refresh'), () => {
        refreshes += 1;
        return HttpResponse.json({});
      }),
    );
    await expect(apiFetch('/auth/login', { method: 'POST', body: {} })).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    expect(refreshes).toBe(0);
  });
});
