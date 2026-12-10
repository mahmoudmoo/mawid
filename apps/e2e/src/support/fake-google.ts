import type { Page } from '@playwright/test';

/** Google Identity Services, as the dashboard loads it. Every E2E page serves a stub instead. */
export const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

/** Client id the E2E web build is given; it is never sent to Google. */
export const E2E_GOOGLE_CLIENT_ID = 'e2e-web.apps.googleusercontent.com';

/** Name of the stub's button, so specs can click it. */
export const FAKE_GOOGLE_BUTTON = 'Fake Google sign-in';

export interface FakeGoogleAccount {
  sub: string;
  email: string;
  email_verified: boolean;
  name?: string;
}

/**
 * The token format of the API's test-only `FakeGoogleTokenVerifier`
 * (`apps/api/src/auth/google/fake-google-token.verifier.ts`), which the E2E API runs with
 * (`GOOGLE_TOKEN_VERIFIER=fake`, only accepted when `NODE_ENV=test`).
 */
export function fakeGoogleToken(account: FakeGoogleAccount): string {
  return `fake-google.${Buffer.from(JSON.stringify(account)).toString('base64url')}`;
}

/**
 * A minimal `google.accounts.id`: `renderButton` draws a plain button that, when clicked, hands
 * the page's `__fakeGoogleCredential` to the callback the dashboard registered, like Google's
 * popup would. Without a credential set it behaves like a closed popup.
 */
const STUB = `
  window.google = { accounts: { id: {
    initialize: function (config) { window.__gisConfig = config; },
    renderButton: function (parent, options) {
      var button = document.createElement('button');
      button.type = 'button';
      button.textContent = ${JSON.stringify(FAKE_GOOGLE_BUTTON)};
      button.setAttribute('data-locale', options.locale || '');
      button.addEventListener('click', function () {
        var credential = window.__fakeGoogleCredential;
        window.__gisConfig.callback(credential ? { credential: credential } : {});
      });
      parent.appendChild(button);
    }
  } } };
`;

/** Serves the stub for the GIS script, so no E2E run ever talks to Google (Standards §7). */
export async function stubGoogleIdentity(page: Page): Promise<void> {
  await page.route(GIS_SCRIPT_URL, (route) =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: STUB }),
  );
}

/** Makes the next click on the stub button "sign in" as `account` (or with a raw token). */
export async function chooseGoogleAccount(page: Page, token: string): Promise<void> {
  await page.evaluate((credential) => {
    (globalThis as { __fakeGoogleCredential?: string }).__fakeGoogleCredential = credential;
  }, token);
}
