'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { Skeleton } from '@/components/ui/skeleton';
import { loadGoogleIdentity } from '@/lib/auth/google-identity';

/** GIS renders buttons between 200 and 400 px wide. */
const MIN_WIDTH = 200;
const MAX_WIDTH = 400;

interface GoogleSignInButtonProps {
  clientId: string;
  /** Receives the Google ID token. The API verifies it; this component never decodes it. */
  onCredential: (idToken: string) => void;
}

/**
 * Google's own "Continue with Google" button (Google Identity Services `renderButton`), so it
 * follows Google's branding rules (white, "G" logo, Google's localized label) by construction.
 * GIS draws it inside an iframe it owns; the token comes back through the callback.
 */
export function GoogleSignInButton({ clientId, onCredential }: GoogleSignInButtonProps) {
  const t = useTranslations('auth.login');
  const locale = useLocale();
  const container = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  // The latest callback without re-rendering Google's button on every parent render.
  const callback = useRef(onCredential);
  useEffect(() => {
    callback.current = onCredential;
  }, [onCredential]);

  useEffect(() => {
    let cancelled = false;
    loadGoogleIdentity()
      .then((id) => {
        const parent = container.current;
        if (cancelled || !parent) return;
        id.initialize({
          client_id: clientId,
          callback: ({ credential }) => {
            if (credential) callback.current(credential);
          },
          ux_mode: 'popup',
          use_fedcm_for_button: true,
          context: 'signin',
        });
        parent.replaceChildren();
        id.renderButton(parent, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          logo_alignment: 'center',
          width: Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.floor(parent.clientWidth))),
          locale,
        });
        setStatus('ready');
      })
      .catch(() => {
        if (!cancelled) setStatus('failed');
      });
    return () => {
      cancelled = true;
    };
  }, [clientId, locale]);

  return (
    <div className="flex min-h-11 flex-col items-center justify-center">
      {status === 'loading' ? (
        <Skeleton data-testid="google-button-skeleton" className="h-11 w-full" />
      ) : null}
      {status === 'failed' ? (
        <p role="status" className="text-muted-foreground text-sm">
          {t('googleUnavailable')}
        </p>
      ) : null}
      <div ref={container} data-testid="google-button" className="flex w-full justify-center" />
    </div>
  );
}
