# 0009. The dashboard's Content-Security-Policy keeps `'unsafe-inline'` scripts for now

Status: Accepted

## Context

The OWASP ZAP baseline against the deployed dashboard reported a Medium finding: no
Content-Security-Policy. A CSP limits what injected markup can do (load script from another host, post data
elsewhere, frame the app). Next.js, however, emits inline bootstrap scripts, so a policy that forbids
inline script breaks every page unless each response carries a per-request nonce, which needs middleware,
dynamic rendering and care with caching and the landing page's static generation.

## Decision

Ship an enforced policy now that closes everything except inline script: `default-src 'self'`,
`script-src 'self' 'unsafe-inline'` plus Google's sign-in script URL, `object-src 'none'`,
`frame-ancestors 'none'`, `base-uri 'self'`, `form-action 'self'`, same-origin `connect-src` (plus Google's
sign-in paths). Set in `apps/web/next.config.ts`, covered by a unit test that fails if framing,
plugins or a foreign script host are ever allowed. Moving to nonces is a tracked follow-up
([SECURITY.md](../SECURITY.md#follow-ups)).

## Consequences

- Good: the finding is resolved without a risky rendering change; framing, plugin, base-tag and foreign
  script/connect vectors are closed; it is also the first step toward a strict policy.
- Bad: `'unsafe-inline'` means an injected inline script would still run. The remaining defenses are React's
  escaping, no `innerHTML`, and httpOnly session cookies (an XSS cannot read the tokens).

## Alternatives considered

- **Nonce-based strict CSP now:** the right end state; deferred because it forces every page to render
  dynamically and would have gone into a launch PR untested against production traffic.
- **Report-only policy:** collects data but protects nothing, and ZAP still flags a missing enforced header.
- **Hash-based allow-list:** Next's inline scripts change on every build, so hashes would have to be generated per deploy.
