# Mawid — Architecture

> Skeleton: sections are filled in by the issues that build each part. Rules live in
> [ENGINEERING.md](ENGINEERING.md); decisions in [adr/](adr/README.md).

## System overview

```mermaid
flowchart LR
    Patient([Patient / Doctor]) --> App[Flutter app<br/>Android + web]
    Admin([Clinic admin]) --> Web[Dashboard<br/>Next.js]
    App -->|"Bearer access token"| API
    Web -->|"/api/* rewrite, cookies"| API
    subgraph API [NestJS API]
        Health[health]
    end
    API --> PG[(PostgreSQL 16<br/>btree_gist)]
```

Planned: auth (email + Google), clinics and doctors, availability engine, bookings with an exclusion
constraint, the AI agent (Gemini function calling behind an `LlmProvider`, pending actions confirmed by
the patient), the dashboard's calendar and conversation audit.

## Repository layout

| Path              | What                                                       |
| ----------------- | ---------------------------------------------------------- |
| `apps/api`        | NestJS API — `controller → service → repository → dto`     |
| `apps/web`        | Next.js clinic dashboard + landing page (next-intl, ar/en) |
| `apps/mobile`     | Flutter app (MAW-2)                                        |
| `apps/e2e`        | Playwright journeys (MAW-5)                                |
| `packages/shared` | Zod schemas and types shared by the API and the dashboard  |
| `packages/config` | ESLint, Prettier and tsconfig presets                      |

## API cross-cutting concerns

- **Config:** every variable validated with Zod at boot (`apps/api/src/config/env.schema.ts`); a bad
  deploy crashes instead of failing later.
- **Errors:** one envelope `{ error: { code, message, requestId, details? } }` (`AllExceptionsFilter`);
  no stack traces or internals leave the server.
- **Logging:** pino JSON logs with a request id per request; credentials and PII redacted.
- **HTTP hardening:** Helmet, strict CORS allow-list.
- **Health:** `GET /health` (liveness + build version), `GET /health/ready` (database reachable, else 503).

## Data model

Arrives with MAW-4.

## Deployment

Arrives with the CI/CD issues (Vercel for API, web and Flutter web; Neon for Postgres).
