# 0008. Demo mode: one-tap logins that can only reach seeded demo accounts

Status: Accepted

## Context

A recruiter or engineer should be able to try Mawid as a patient, a doctor and the clinic admin in ten
seconds, without signing up or being handed a password. But a passwordless sign-in route is exactly the
kind of thing that becomes a back door, and shared accounts invite abuse: renaming the demo patient
to something offensive for the next visitor, or draining the AI quota.

## Decision

- **Off by default.** `POST /auth/demo` and `GET /auth/demo` exist only when `DEMO_MODE` is exactly
  `true`; otherwise they answer **404**, as if the route did not exist. The sign-in screens ask
  `GET /auth/demo` and show the buttons only on a 200.
- **A role, never an identity.** The body carries one of `PATIENT | DOCTOR | CLINIC_ADMIN`; the API picks the
  account. Only users flagged `isDemo` by the seed can be reached, so a real account, even a real admin,
  can never be signed in this way. Extra body fields are ignored.
- **Fake data only, restricted.** Demo users cannot change name or phone (`403 DEMO_RESTRICTED`) and may send 30
  assistant messages per rolling day (`429 DEMO_QUOTA_EXCEEDED`). The route has the same per-IP limit as other sign-in routes.
- **Nightly reset.** A scheduled workflow (`reset-demo.yml`) deletes the demo clinic's bookings, conversations,
  notifications and sessions and rebuilds a realistic week around today, so every visitor starts clean.

## Consequences

- Good: one tap to a working demo with realistic data; a misconfigured production cannot expose real users
  because the route is closed and the reachable accounts are fake by construction.
- Good: the cost of a leaked demo is bounded by the quotas and the reset.
- Bad: while enabled, anyone can act as the demo admin of the demo clinic until the next reset. The
  deployment must therefore hold fake data only (documented in [deploy.md](../deploy.md#demo-mode)).
- Bad: the reset needs the direct database URL as a CI secret.

## Alternatives considered

- **Published demo passwords:** simplest, but visitors lock each other out, and a password is a credential
  that can end up reused or scanned.
- **A separate demo deployment and database:** the strongest isolation, but a second set of environments and
  secrets to run for a portfolio project; the flag plus fake-only data gives the same safety here.
- **Time-limited temporary accounts per visitor:** nicest experience, but needs account cleanup and abuse
  handling that a shared, resettable clinic avoids.
