# Architecture decision records

Short records of the decisions that shape Mawid: the context, what was chosen, what was given up. A
record is never rewritten when the decision changes; a new one supersedes it.

| #                                                         | Decision                                                    | Status   |
| --------------------------------------------------------- | ----------------------------------------------------------- | -------- |
| [0001](0001-monorepo-and-stack.md)                        | Monorepo and technology stack                               | Accepted |
| [0002](0002-bundle-api-function-for-vercel.md)            | Bundle the API's Vercel function with esbuild               | Accepted |
| [0003](0003-cookie-sessions-for-web-bearer-for-mobile.md) | Cookie sessions for the web, bearer tokens for mobile       | Accepted |
| [0004](0004-google-sign-in-and-account-linking.md)        | Google sign-in and account linking                          | Accepted |
| [0005](0005-availability-computed-not-stored.md)          | Availability is computed, not stored                        | Accepted |
| [0006](0006-double-booking-exclusion-constraint.md)       | Double booking: exclusion constraint, idempotency, re-check | Accepted |
| [0007](0007-agent-pending-actions-human-confirmation.md)  | The AI agent proposes; only the patient's tap confirms      | Accepted |
| [0008](0008-demo-mode.md)                                 | Demo mode: one-tap logins that only reach seeded accounts   | Accepted |
| [0009](0009-dashboard-csp-without-nonces.md)              | The dashboard CSP keeps inline scripts until nonces         | Accepted |

Template: Status, Context, Decision, Consequences (good and bad), Alternatives considered.
