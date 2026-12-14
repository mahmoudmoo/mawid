/** Public destinations of the landing page. Defaults are the production deployments. */
export interface LandingLinks {
  /** Flutter web build of the patient app (the "Try the web app" demo). */
  webApp: string;
  /** Rolling `latest` GitHub release: always the newest APK. */
  apk: string;
  /** Project repository (footer). */
  github: string;
  /** Author's LinkedIn; the footer link is omitted when unset. */
  linkedin: string | null;
}

export const DEFAULT_LANDING_LINKS = {
  webApp: 'https://mawid-mobile.vercel.app',
  apk: 'https://github.com/mahmoudmoo/mawid/releases/download/latest/mawid.apk',
  github: 'https://github.com/mahmoudmoo/mawid',
} as const;

/** Returns the URL when it is a valid http(s) address, otherwise null (typos and `javascript:` are ignored). */
function parseHttpUrl(raw: string | undefined): string | null {
  if (raw === undefined || raw.trim() === '') return null;
  try {
    const url = new URL(raw.trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Landing links, overridable per deployment with `NEXT_PUBLIC_*` Config variables (never secrets).
 * Security: every value is parsed as an http(s) URL, so a malformed or `javascript:` value can
 * never become an `href`.
 */
export function getLandingLinks(
  env: Readonly<Record<string, string | undefined>> = {
    NEXT_PUBLIC_WEB_APP_URL: process.env.NEXT_PUBLIC_WEB_APP_URL,
    NEXT_PUBLIC_APK_URL: process.env.NEXT_PUBLIC_APK_URL,
    NEXT_PUBLIC_GITHUB_URL: process.env.NEXT_PUBLIC_GITHUB_URL,
    NEXT_PUBLIC_LINKEDIN_URL: process.env.NEXT_PUBLIC_LINKEDIN_URL,
  },
): LandingLinks {
  return {
    webApp: parseHttpUrl(env.NEXT_PUBLIC_WEB_APP_URL) ?? DEFAULT_LANDING_LINKS.webApp,
    apk: parseHttpUrl(env.NEXT_PUBLIC_APK_URL) ?? DEFAULT_LANDING_LINKS.apk,
    github: parseHttpUrl(env.NEXT_PUBLIC_GITHUB_URL) ?? DEFAULT_LANDING_LINKS.github,
    linkedin: parseHttpUrl(env.NEXT_PUBLIC_LINKEDIN_URL),
  };
}
