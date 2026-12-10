/** Google Identity Services script. Loaded only on the sign-in page, only when configured. */
export const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

/** The part of `google.accounts.id` this app uses (GIS JavaScript API reference). */
export interface GoogleAccountsId {
  initialize(config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
    ux_mode?: 'popup' | 'redirect';
    use_fedcm_for_button?: boolean;
    context?: 'signin' | 'signup' | 'use';
  }): void;
  renderButton(
    parent: HTMLElement,
    options: {
      type?: 'standard' | 'icon';
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      // GIS also accepts a physical side, which would not mirror in RTL; only centring is used.
      logo_alignment?: 'center';
      width?: number;
      locale?: string;
    },
  ): void;
}

declare global {
  interface Window {
    google?: { accounts?: { id?: GoogleAccountsId } };
  }
}

/**
 * The OAuth web client id baked in at build time. Empty means Google sign-in is not configured
 * for this deployment, and the button is not shown at all.
 */
export function googleClientId(): string {
  return (process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? '').trim();
}

let loading: Promise<GoogleAccountsId> | null = null;

/**
 * Loads the GIS script once per page and resolves with `google.accounts.id`. A failed load is
 * not cached, so the next mount (e.g. after a reconnect) tries again.
 */
export function loadGoogleIdentity(): Promise<GoogleAccountsId> {
  const ready = window.google?.accounts?.id;
  if (ready) return Promise.resolve(ready);

  loading ??= new Promise<GoogleAccountsId>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => {
      const id = window.google?.accounts?.id;
      if (id) resolve(id);
      else reject(new Error('Google Identity Services did not initialise'));
    };
    script.onerror = () => {
      script.remove();
      reject(new Error('Google Identity Services failed to load'));
    };
    document.head.append(script);
  }).catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}
