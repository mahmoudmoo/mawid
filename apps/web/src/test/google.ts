import { vi } from 'vitest';

import type { GoogleAccountsId } from '@/lib/auth/google-identity';

/**
 * A stand-in for Google Identity Services (no network, no real Google in tests, Standards §7).
 * `renderButton` draws a plain button; `signIn(credential)` simulates the user finishing
 * Google's popup, and `signIn()` the popup closing without a credential.
 */
export function installFakeGoogle() {
  let callback: ((response: { credential?: string }) => void) | undefined;
  const id = {
    initialize: vi.fn<GoogleAccountsId['initialize']>((config) => {
      callback = config.callback;
    }),
    renderButton: vi.fn<GoogleAccountsId['renderButton']>((parent) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Google';
      parent.append(button);
    }),
  };
  window.google = { accounts: { id } };
  return {
    id,
    signIn(credential?: string) {
      callback?.(credential === undefined ? {} : { credential });
    },
    uninstall() {
      delete window.google;
    },
  };
}
