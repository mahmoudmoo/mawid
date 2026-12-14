import { http, HttpResponse } from 'msw';

import type { HealthResponse } from '@mawid/shared';

export const TEST_API_URL = 'http://api.test';

/** The dashboard calls the API through its own origin (`/api/*`), which in jsdom is this origin. */
const SAME_ORIGIN_API = `${globalThis.location.origin}/api`;

export const healthyResponse: HealthResponse = { status: 'ok', version: '0.1.0', uptime: 12 };

export const handlers = [
  http.get(`${TEST_API_URL}/health`, () => HttpResponse.json(healthyResponse)),
  // Default session state: signed out. Tests that need a user override these with server.use().
  http.get(`${SAME_ORIGIN_API}/me`, () => new HttpResponse(null, { status: 401 })),
  http.post(`${SAME_ORIGIN_API}/auth/refresh`, () => new HttpResponse(null, { status: 401 })),
  // Demo mode is off unless a test turns it on (the real API answers 404).
  http.get(`${SAME_ORIGIN_API}/auth/demo`, () => new HttpResponse(null, { status: 404 })),
];
