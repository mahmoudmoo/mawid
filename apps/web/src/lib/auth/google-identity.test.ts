import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installFakeGoogle } from '@/test/google';

import { GIS_SCRIPT_URL, googleClientId, type GoogleAccountsId } from './google-identity';

/** A fresh module per test: the loader caches its in-flight promise at module level. */
async function freshLoader(): Promise<() => Promise<GoogleAccountsId>> {
  vi.resetModules();
  return (await import('./google-identity')).loadGoogleIdentity;
}

function injectedScript(): HTMLScriptElement | null {
  return document.head.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
}

describe('googleClientId', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('is empty when the deployment has no client id (Google sign-in hidden)', () => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', '');
    expect(googleClientId()).toBe('');
  });

  it('returns the trimmed client id', () => {
    vi.stubEnv('NEXT_PUBLIC_GOOGLE_CLIENT_ID', ' 1-web.apps.googleusercontent.com ');
    expect(googleClientId()).toBe('1-web.apps.googleusercontent.com');
  });
});

describe('loadGoogleIdentity', () => {
  beforeEach(() => {
    injectedScript()?.remove();
    delete window.google;
  });

  it('resolves at once when GIS is already on the page', async () => {
    const fake = installFakeGoogle();
    const load = await freshLoader();

    await expect(load()).resolves.toBe(fake.id);
    expect(injectedScript()).toBeNull();
  });

  it('injects the script once and resolves when it has loaded', async () => {
    const load = await freshLoader();
    const first = load();
    const second = load();

    const script = injectedScript();
    expect(script?.async).toBe(true);
    expect(document.head.querySelectorAll(`script[src="${GIS_SCRIPT_URL}"]`)).toHaveLength(1);
    const fake = installFakeGoogle();
    script?.dispatchEvent(new Event('load'));

    await expect(first).resolves.toBe(fake.id);
    await expect(second).resolves.toBe(fake.id);
  });

  it('rejects when the script loads but GIS is missing', async () => {
    const load = await freshLoader();
    const promise = load();
    injectedScript()?.dispatchEvent(new Event('load'));

    await expect(promise).rejects.toThrow(/did not initialise/);
  });

  it('rejects on a network error and tries again on the next call', async () => {
    const load = await freshLoader();
    const failed = load();
    injectedScript()?.dispatchEvent(new Event('error'));

    await expect(failed).rejects.toThrow(/failed to load/);
    expect(injectedScript()).toBeNull();

    const retry = load();
    expect(injectedScript()).not.toBeNull();
    const fake = installFakeGoogle();
    injectedScript()?.dispatchEvent(new Event('load'));
    await expect(retry).resolves.toBe(fake.id);
  });
});
