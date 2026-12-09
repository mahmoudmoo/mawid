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

Prisma schema: `apps/api/prisma/schema.prisma`. Ids are cuid2; every instant is a UTC `timestamptz`;
working hours are clinic-local minutes since midnight, read in `Clinic.timeZone` (`Africa/Cairo`, which
observes DST — conversions go through `src/common/time/zoned-time.ts`, never a fixed offset).

```mermaid
erDiagram
    Clinic ||--o{ User : "staff (admins, doctors)"
    Clinic ||--o{ Doctor : employs
    Clinic ||--o{ Booking : holds
    Clinic ||--o{ AgentConversation : "audited by"
    Specialty ||--o{ Doctor : classifies
    User |o--o| Doctor : "login of"
    User ||--o{ AuthIdentity : "signs in with"
    User ||--o{ RefreshToken : owns
    RefreshToken |o--o| RefreshToken : "replaced by"
    User ||--o{ Booking : "books (patient)"
    User ||--o{ Notification : receives
    User ||--o{ AgentConversation : "chats (patient)"
    User ||--o{ PendingAgentAction : "confirms (patient)"
    Doctor ||--o{ WorkingHours : works
    Doctor ||--o{ TimeOff : "is away"
    Doctor ||--o{ Booking : sees
    Booking |o--o| Booking : "rescheduled from"
    AgentConversation ||--o{ AgentMessage : contains
    AgentConversation ||--o{ AgentToolCall : logs
    AgentConversation ||--o{ PendingAgentAction : proposes
    AgentMessage |o--o{ AgentToolCall : triggers

    Clinic {
        string id PK
        string name
        string nameAr
        string timeZone
        string address
        string phone
    }
    User {
        string id PK
        string email UK "lower-cased"
        string passwordHash "null = Google only"
        string fullName
        Role role
        string clinicId FK "null for patients"
        Locale locale
    }
    AuthIdentity {
        string id PK
        string userId FK
        AuthProvider provider
        string subject "UK with provider"
    }
    RefreshToken {
        string id PK
        string userId FK
        string tokenHash UK
        string familyId
        timestamptz expiresAt
        timestamptz revokedAt
        string replacedById FK
    }
    Specialty {
        string id PK
        string key UK
        string nameEn
        string nameAr
    }
    Doctor {
        string id PK
        string clinicId FK
        string userId FK
        string specialtyId FK
        int feeEgp "gt 0"
        int visitMinutes
        boolean acceptingBookings
        float ratingAvg
        int ratingCount
    }
    WorkingHours {
        string id PK
        string doctorId FK
        int weekday "0-6"
        int startMinute
        int endMinute
    }
    TimeOff {
        string id PK
        string doctorId FK
        timestamptz startsAt
        timestamptz endsAt
    }
    Booking {
        string id PK
        string code UK "MW-2001…"
        string clinicId FK
        string doctorId FK
        string patientId FK
        timestamptz startsAt
        timestamptz endsAt
        BookingStatus status
        BookingSource source
        string idempotencyKey "UK with patientId"
        boolean needsReschedule
    }
    Notification {
        string id PK
        string userId FK
        NotificationType type
        json payload
        timestamptz readAt
    }
    AgentConversation {
        string id PK
        string patientId FK
        string clinicId FK
    }
    AgentMessage {
        string id PK
        string conversationId FK
        AgentMessageRole role
        string content
        Locale locale
    }
    AgentToolCall {
        string id PK
        string conversationId FK
        string messageId FK
        string name
        json args
        string resultSummary
        boolean ok
        int latencyMs
    }
    PendingAgentAction {
        string id PK
        string conversationId FK
        string patientId FK
        PendingActionKind kind
        json payload
        PendingActionStatus status
        timestamptz expiresAt
    }
```

### Integrity rules enforced by Postgres

Hand-written SQL in `prisma/migrations/*_booking_integrity`, covered by `test/database/constraints.int-spec.ts`:

| Rule                                                                                                                                                                                                                               | Why                                                                                                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `booking_no_overlap`: `EXCLUDE USING gist ("doctorId" WITH =, tstzrange("startsAt","endsAt",'[)') WITH &&) WHERE (status = 'CONFIRMED')`                                                                                           | Two concurrent requests for one slot both see it free; only the database can reject the second insert atomically. Mapped to `409 SLOT_TAKEN` by `mapPrismaError`. `[)` allows back-to-back visits; non-confirmed rows never block. |
| Composite FK `Booking(doctorId, clinicId) → Doctor(id, clinicId)`                                                                                                                                                                  | A booking can never point at another clinic's doctor (tenant consistency).                                                                                                                                                         |
| `Booking.code` from sequence `booking_code_seq`                                                                                                                                                                                    | Unique human reference without read-then-write races.                                                                                                                                                                              |
| `UNIQUE (patientId, idempotencyKey)`                                                                                                                                                                                               | A retried `POST /bookings` cannot create a second booking.                                                                                                                                                                         |
| CHECKs: `endsAt > startsAt` (Booking, TimeOff); `0 ≤ startMinute < endMinute ≤ 1440`, `weekday 0–6`; `feeEgp > 0`, `visitMinutes > 0`, rating in 0–5; `cancelledAt` set iff CANCELLED; lower-cased email; `clinicId` set iff staff | Bad rows are rejected at the source, whatever code path writes them.                                                                                                                                                               |

### Demo data

`pnpm db:up && pnpm db:migrate && pnpm db:seed` creates the Smile Care clinic from the prototype (4 specialties,
5 doctors, Sat–Thu 16:00–20:00, one time-off block, ~45 bookings over the current week) and the demo logins
`admin@smilecare.example`, `ahmed.samir@smilecare.example` and `youssef.ali@mawid.example`, all with the
password from `SEED_DEMO_PASSWORD`. The seed is idempotent.

## Deployment

Arrives with the CI/CD issues (Vercel for API, web and Flutter web; Neon for Postgres).
