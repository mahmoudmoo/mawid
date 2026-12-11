import { ApiErrorSchema } from '@mawid/shared';

/** Same-origin prefix that `next.config.ts` rewrites to the API, so session cookies stay first-party. */
export const API_PREFIX = '/api';

/** A non-2xx API answer. Callers branch on `code` (stable), never on the message. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`API request failed with ${status} ${code}`);
    this.name = 'ApiRequestError';
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
}

async function send(path: string, { method = 'GET', body }: RequestOptions): Promise<Response> {
  return fetch(new URL(`${API_PREFIX}${path}`, globalThis.location.origin), {
    method,
    // Same-origin only: the browser attaches the HttpOnly session cookies, scripts never see them.
    credentials: 'same-origin',
    ...(body === undefined
      ? {}
      : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
}

let refreshing: Promise<boolean> | null = null;

/**
 * Trades the refresh cookie for new session cookies. One call at a time: several requests that
 * fail with 401 together share a single refresh, because the API rotates the refresh token on
 * use and a second parallel call would look like token reuse and revoke the session.
 */
function refreshSession(): Promise<boolean> {
  refreshing ??= send('/auth/refresh', { method: 'POST' })
    .then((response) => response.ok)
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

async function toError(response: Response): Promise<ApiRequestError> {
  const parsed = ApiErrorSchema.safeParse(await response.json().catch(() => null));
  return new ApiRequestError(response.status, parsed.success ? parsed.data.error.code : 'UNKNOWN');
}

/**
 * Calls the API through the same-origin proxy. On a 401 from a normal endpoint it refreshes the
 * session once and retries; auth endpoints are never retried (a 401 there is the real answer).
 * Resolves with the parsed JSON body, or `undefined` for 204.
 */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let response = await send(path, options);
  if (response.status === 401 && !path.startsWith('/auth/') && (await refreshSession())) {
    response = await send(path, options);
  }
  if (!response.ok) throw await toError(response);
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}
