# 0003. Cookie sessions for the web, bearer tokens for mobile

Status: Accepted

The issue (MAW-7) named this record `0002-…`; that number was already taken by the Vercel bundling ADR,
so it is 0003.

## Context

One API serves two very different clients. The clinic dashboard runs in a browser, where any token
JavaScript can read is one XSS bug away from being stolen. The Flutter app runs natively on Android
(and as a web build for the demo), where there is no shared cookie jar and no `Origin` header, and the
platform offers encrypted storage (Keystore / Keychain via `flutter_secure_storage`). Standards §10
fixes the token model: a 15-minute JWT access token and a 30-day opaque refresh token, stored hashed,
rotated on every use, with reuse detection.

## Decision

**Two transports for the same tokens, chosen per request by the `X-Client` header.**

- **Web (default):** tokens are `HttpOnly` cookies (`Secure` in production). Access cookie
  `SameSite=Lax; Path=/`; refresh cookie `SameSite=Strict; Path=/api/auth`. The dashboard reaches the API
  through its own `/api/*` rewrite, so the cookies are first-party. Every POST/PATCH/PUT/DELETE in web
  mode must carry an allowed `Origin` (or `Referer`) — CSRF defense on top of `SameSite`.
- **Mobile (`X-Client: mobile`):** signup/login/refresh answer `{ user, accessToken, refreshToken,
expiresIn }`; the app sends `Authorization: Bearer` and posts the refresh token in the body. The API
  never sets a cookie in this mode and reads the refresh token from the body only. The `Origin` check
  is skipped for such requests **only when they carry no cookies**.
- `JwtAuthGuard` takes the bearer header if present, else the access cookie. It does not branch on the
  client-controlled `X-Client` header at all: a browser never attaches a bearer header by itself, and
  any request carrying cookies has already passed the `Origin` check.
- All tokens of one login share a `familyId`; a reused (already rotated) refresh token revokes that
  family only, so a theft on one device does not sign the user out everywhere.

Why the header cannot be abused: a cross-site page cannot add `X-Client` without a CORS preflight, which
the allow-list refuses, so it cannot switch a victim's browser into mobile mode to dodge the `Origin`
check — and even if it could, a request that carries cookies is `Origin`-checked regardless of the
header, so the header alone never switches the check off.

## Consequences

- Good: no token is ever readable by dashboard JavaScript; the app gets a plain, documented bearer
  protocol; both share one service, one token format and one set of tests.
- Good: role and clinic ride in the access token, so `RolesGuard` needs no database read.
- Bad: role or clinic changes take effect only at the next refresh (at most 15 minutes).
- Bad: on Flutter **web** the refresh token sits in session storage, which page scripts can read. The
  demo accepts that: the web build is a showcase, the real client is the Android APK (Keystore). The
  access token is short-lived and a stolen refresh token is caught by reuse detection the next time
  either party uses it.
- Bad: two code paths in the controller; integration tests cover both (cookies set in web mode, never
  in mobile mode).

## Mobile client (MAW-8)

- Only the **refresh token** is persisted (`flutter_secure_storage`: Android Keystore; browser storage on
  Flutter web). The access token lives in memory and is re-issued at every launch by exchanging the stored
  refresh token, which also re-validates the session server-side. A rejected token is wiped; an offline launch
  keeps it for the next attempt.
- One dio interceptor attaches the bearer token and, on a 401, refreshes **once** and retries. Refresh is
  single-flight: the API rotates refresh tokens, so two parallel refreshes would present an already used token
  and revoke the whole family as a suspected theft. A refresh the server rejects logs the user out; a network
  failure does not.
- **Flutter web token storage:** a browser has no keystore, so the web build's refresh token is readable by
  page scripts (an XSS bug would expose it). Accepted for the demo build; the shipped client is the Android APK.
  Mitigations: 15-minute access tokens, rotation with reuse detection, and no third-party scripts in the app.

## Alternatives considered

- **Bearer everywhere (tokens in `localStorage` for the dashboard):** simpler, but any XSS steals
  sessions. Rejected by Standards §10.
- **Cookies everywhere (cookie jar in the app):** native HTTP clients handle cookies poorly, and the app
  would need a CSRF story it does not otherwise need.
- **Separate endpoints per client (`/auth/mobile/login`):** duplicates routes and docs for no security
  gain over a header.
