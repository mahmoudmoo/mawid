# Mawid — Architecture

How Mawid is put together: the pieces and how they talk, the booking and agent flows, the data model
and what the database guarantees. Rules live in [ENGINEERING.md](ENGINEERING.md); each decision and what
was given up is in [adr/](adr/README.md); threats and controls in [SECURITY.md](SECURITY.md).

## System overview

```mermaid
flowchart LR
    Patient([Patient / Doctor]) --> App[Flutter app<br/>Android + web]
    Admin([Clinic admin]) --> Web[Dashboard + landing<br/>Next.js]
    App -->|"Bearer access token"| API
    Web -->|"/api/* rewrite, cookies"| API
    subgraph API [NestJS API]
        Auth[auth, roles, Google, demo]
        Doctors[doctors, schedule, calendar, stats]
        Avail[availability]
        Book[bookings]
        Agent[agent: chat, tools, pending actions, audit]
        Notif[notifications]
    end
    Agent --> Avail
    Agent --> Book
    Book --> Avail
    Book --> Notif
    API --> PG[(PostgreSQL 16<br/>btree_gist)]
    Agent -->|"function calling<br/>(LlmProvider)"| Gemini[[Gemini]]
```

- **Two clients, one API.** The dashboard is same-origin with the API through a `/api/*` rewrite, so session
  cookies are first-party; the Flutter app sends bearer tokens ([ADR 0003](adr/0003-cookie-sessions-for-web-bearer-for-mobile.md)).
- **Availability is computed**, never stored ([ADR 0005](adr/0005-availability-computed-not-stored.md)), and
  bookings can never overlap because Postgres refuses them ([ADR 0006](adr/0006-double-booking-exclusion-constraint.md)).
- **The model is behind an interface** (`LlmProvider`): Gemini in production, a scripted fake in every test.
- **Serverless by design:** no in-process state matters for correctness; rate limits and idempotency live in Postgres.

### Key decisions

| Decision                                            | Record                                                        |
| --------------------------------------------------- | ------------------------------------------------------------- |
| Monorepo, stack, shared Zod schemas                 | [0001](adr/0001-monorepo-and-stack.md)                        |
| One esbuild-bundled function for the API on Vercel  | [0002](adr/0002-bundle-api-function-for-vercel.md)            |
| Cookies for the web, bearer for mobile              | [0003](adr/0003-cookie-sessions-for-web-bearer-for-mobile.md) |
| Google sign-in and account linking                  | [0004](adr/0004-google-sign-in-and-account-linking.md)        |
| Availability computed, not stored                   | [0005](adr/0005-availability-computed-not-stored.md)          |
| Exclusion constraint + idempotency + re-check       | [0006](adr/0006-double-booking-exclusion-constraint.md)       |
| The agent proposes, the patient confirms            | [0007](adr/0007-agent-pending-actions-human-confirmation.md)  |
| One-tap demo logins that cannot reach real accounts | [0008](adr/0008-demo-mode.md)                                 |
| CSP with `'unsafe-inline'` scripts until nonces     | [0009](adr/0009-dashboard-csp-without-nonces.md)              |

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
  no stack traces or internals leave the server. Database contention (pool exhausted, deadlock or
  serialization victim) answers a retryable **503 `SERVICE_BUSY`**, never a generic 500.
- **Logging:** pino JSON logs with a request id per request; credentials and PII redacted.
- **HTTP hardening:** Helmet, strict CORS allow-list, per-IP rate limits on signup and login.
- **Auth:** every route is private unless marked `@Public()`; see [Authentication](#authentication).
- **Health:** `GET /health` (liveness + build version), `GET /health/ready` (database reachable, else 503).

## Authentication

Email + password accounts and Google sign-in. One API serves two kinds of
client, so a session can travel in two ways; the `X-Client` header picks one
([ADR 0003](adr/0003-cookie-sessions-for-web-bearer-for-mobile.md)).

|                                 | Web mode (dashboard, default)                                                             | Mobile mode (`X-Client: mobile`)                                     |
| ------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Signup / login / refresh answer | `{ user }` + `Set-Cookie`                                                                 | `{ user, accessToken, refreshToken, expiresIn }`, never a cookie     |
| Access token sent as            | `access_token` cookie (`HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production)      | `Authorization: Bearer …`                                            |
| Refresh token sent as           | `refresh_token` cookie (`HttpOnly`, `SameSite=Strict`, `Path=/api/auth`)                  | `{ refreshToken }` in the body of `/auth/refresh` and `/auth/logout` |
| CSRF defense                    | `SameSite` + `OriginGuard`: POST/PATCH/PUT/DELETE need an allowed `Origin` (or `Referer`) | skipped only for requests without cookies (no ambient credentials)   |
| Client storage                  | browser cookie jar (no tokens in JS)                                                      | `flutter_secure_storage` (session storage on Flutter web)            |

The dashboard calls the API through its own `/api/*` rewrite, so cookies stay first-party; the
refresh cookie's path therefore includes the `/api` prefix (`AUTH_COOKIE_PATH_PREFIX`). A
non-secret `has_session` cookie tells the dashboard's middleware that a refresh cookie exists.

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant DB as Postgres
    C->>A: POST /auth/login {email, password}
    A->>DB: user by email · argon2id verify (dummy verify for unknown emails)
    A->>DB: RefreshToken {sha256(token), familyId: new}
    A-->>C: access JWT (15 min) + refresh token (30 days)
    C->>A: POST /auth/refresh (token)
    A->>DB: revoke old, insert new (same family) in one transaction
    A-->>C: new pair
    C->>A: POST /auth/refresh (the OLD token again)
    A->>DB: revoke every live token of that family
    A-->>C: 401 SESSION_EXPIRED
```

- **Tokens:** access = JWT HS256 `{ sub, role, cid }`, 15 min, algorithm pinned on verify,
  `JWT_ACCESS_SECRET_PREVIOUS` accepted during a rotation. Refresh = 32 random bytes, only its SHA-256
  stored, rotated on every use with a compare-and-set, so two concurrent uses cannot both win.
- **Reuse detection:** a rotated token presented again means it was copied; its whole family (that one
  login) is revoked. Other devices keep their own families.
- **Guards (global, in order):** `OriginGuard` (CSRF, web mode) → `JwtAuthGuard` (`@Public()` opt-out)
  → `RolesGuard` (`@Roles(...)`; doctors/admins without a clinic are refused).
- **Scoping:** `@CurrentUser()` gives `{ userId, role, clinicId }` from the token; admin/doctor routes
  take `@CurrentClinicId()`, never a clinic id from the request.
- **Signup** always creates a `PATIENT`; there is no role field (unknown keys are stripped).
- **Rate limit:** signup and login, 5/min/IP (`@nestjs/throttler`) with counters in Postgres
  (`RateLimitBucket`) because serverless instances share no memory. Bucket keys are hashes, not IPs.
- **Logs:** failed logins log a masked email (`y***@mawid.example`); tokens, cookies and passwords are
  redacted by pino.

| Endpoint             | Success                                                                 | Errors                                                     |
| -------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------- |
| `POST /auth/signup`  | 201                                                                     | 400 `VALIDATION_ERROR`, 403 origin, 409 `EMAIL_TAKEN`, 429 |
| `POST /auth/login`   | 200                                                                     | 400, 401 `INVALID_CREDENTIALS`, 403 origin, 429            |
| `POST /auth/refresh` | 200                                                                     | 400, 401 `SESSION_EXPIRED`                                 |
| `POST /auth/logout`  | 204                                                                     | —                                                          |
| `GET /me`            | 200 `{ id, fullName, email, phone, role, clinicId, doctorId?, locale }` | 401                                                        |
| `PATCH /me`          | 200                                                                     | 400, 401                                                   |

## Availability

`GET /doctors/:id/availability?from=YYYY-MM-DD&days=1..30` (default today, 7 days) answers
`{ doctorId, timeZone, visitMinutes, days: [{ date, closed, slots: [{ startsAt, endsAt, available }] }] }`.
`GET /availability/search?specialty&date&days&after&before&limit` answers the earliest free slots across
doctors (`after` inclusive, `before` exclusive on the slot's clinic-local start; default today, 1 day,
5 results, max 20). Slots are computed, not stored ([ADR 0005](adr/0005-availability-computed-not-stored.md)):

- **Engine** (`availability.engine.ts`, pure): step = `visitMinutes` from the start of each working
  range; time off and slots before `now + 30 min` are left out; CONFIRMED bookings mark a slot
  `available: false`; a weekday with no hours is `closed`. Wall-clock math in `Clinic.timeZone`, answered
  as ISO with the clinic offset; DST nights skip non-existent times and keep visits exactly
  `visitMinutes` long.
- **Scope:** like `GET /doctors/:id` — staff see their clinic only (another clinic's doctor → 404), patients
  see every bookable doctor; doctors not accepting bookings → 404.
- **Cache:** per instance, per doctor/day, 30 s; invalidated by hours, time-off and doctor edits in the
  same instance (`AvailabilityCache.invalidateDoctor`, also for bookings in MAW-14). The exclusion
  constraint stays the final word on double booking.

## Bookings

`apps/api/src/bookings/` — integrity is layered ([ADR 0006](adr/0006-double-booking-exclusion-constraint.md)):
an availability **re-check** read fresh from the database (`AvailabilityService.slotStatus`, never the
cache), the `booking_no_overlap` **exclusion constraint** as the final guard (23P01 → 409 `SLOT_TAKEN`),
and a per-patient **`Idempotency-Key`** for retries. Writes that can enter the constraint (create,
reschedule) first take a per-doctor transaction advisory lock, so concurrent inserts into one slot
cannot deadlock inside the constraint (MAW-28). Every write invalidates the doctor's cached days.

| Endpoint                                 | Role                                  | Success                         | Errors                                                                                                                           |
| ---------------------------------------- | ------------------------------------- | ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `POST /bookings`                         | PATIENT                               | 201 `{ booking }`               | 400 (body / `Idempotency-Key`), 404, 409 `SLOT_TAKEN` / `IDEMPOTENCY_MISMATCH`, 422 `OUTSIDE_WORKING_HOURS` / `BOOKING_TOO_SOON` |
| `GET /bookings/me?status=upcoming\|past` | PATIENT                               | 200 `{ bookings }`              | 400                                                                                                                              |
| `POST /bookings/:id/cancel`              | PATIENT (own) / CLINIC_ADMIN (clinic) | 200 `{ booking }`               | 404, 409 `TOO_LATE_TO_CANCEL` (patient, < 2 h) / `BOOKING_NOT_ACTIVE`                                                            |
| `POST /bookings/:id/reschedule`          | PATIENT (own)                         | 200 `{ booking }` (the new one) | 400, 404, 409 `SLOT_TAKEN` / `TOO_LATE_TO_CANCEL` / `BOOKING_NOT_ACTIVE`, 422                                                    |
| `GET /doctor/bookings?date=`             | DOCTOR                                | 200 `{ bookings }` + patient    | 400, 404 (no profile)                                                                                                            |
| `POST /doctor/bookings/:id/status`       | DOCTOR (own)                          | 200 `{ booking }`               | 400, 404, 409 `BOOKING_NOT_STARTED` / `BOOKING_NOT_ACTIVE`                                                                       |
| `GET /admin/bookings?date=&doctorId=`    | CLINIC_ADMIN                          | 200 `{ bookings }` + patient    | 400                                                                                                                              |
| `POST /admin/bookings`                   | CLINIC_ADMIN                          | 201 `{ booking }` (`PHONE`)     | 400, 404, 409 `SLOT_TAKEN`, 422                                                                                                  |

All also answer 401 without a session and 403 for the wrong role; another patient's, doctor's or clinic's
booking is 404. Times are ISO with the clinic offset. Day lists cover one clinic-local day and leave
cancelled bookings out. Booking writes are limited to 30/min per user. Rules: patients book from
`now + 30 min` (staff from `now`); the time must be an actual slot of the doctor; a patient may cancel or
reschedule until 2 h before the start; attendance can be marked only once a visit has started
(`CONFIRMED ⇄ ATTENDED ⇄ NO_SHOW`). A phone booking creates (or reuses) a password-less PATIENT record
keyed by a synthetic `phone-<digits>@phone.mawid.invalid` email — never matched against real accounts.

### Create

```mermaid
sequenceDiagram
    autonumber
    participant App as Mobile app
    participant API as BookingsService
    participant Av as AvailabilityService
    participant DB as Postgres
    App->>API: POST /bookings (Idempotency-Key, doctorId, startsAt)
    API->>DB: find booking by (patientId, key)
    alt key seen within 24 h
        API-->>App: 201 same booking (or 409 IDEMPOTENCY_MISMATCH if the body differs)
    end
    API->>API: startsAt ≥ now + 30 min? else 422 BOOKING_TOO_SOON
    API->>Av: slotStatus(doctor, startsAt)
    Av->>DB: hours, time off, CONFIRMED bookings of that day (no cache)
    Av-->>API: FREE / TAKEN / OUTSIDE_HOURS
    Note over API: TAKEN → 409 SLOT_TAKEN · OUTSIDE_HOURS → 422 OUTSIDE_WORKING_HOURS
    API->>DB: INSERT Booking (CONFIRMED, endsAt = startsAt + visitMinutes)
    alt booking_no_overlap rejects (23P01) — a concurrent request won
        DB-->>API: exclusion violation
        API->>DB: find booking by (patientId, key) — our own retry?
        API-->>App: 201 that booking, else 409 SLOT_TAKEN
    else committed
        DB-->>API: row with code MW-xxxx (sequence)
        API->>API: AvailabilityCache.invalidateDoctor
        API-->>App: 201 { booking }
    end
```

### Reschedule

```mermaid
sequenceDiagram
    autonumber
    participant App as Mobile app
    participant API as BookingsService
    participant Av as AvailabilityService
    participant DB as Postgres
    App->>API: POST /bookings/:id/reschedule { startsAt }
    API->>DB: find booking (id, patientId = me) → 404 if not mine
    API->>API: CONFIRMED? ≥ 2 h before start? (409 BOOKING_NOT_ACTIVE / TOO_LATE_TO_CANCEL)
    API->>Av: slotStatus(doctor, new startsAt, excluding this booking)
    Av-->>API: FREE (else 409 / 422, nothing written)
    API->>DB: BEGIN
    API->>DB: UPDATE old SET CANCELLED WHERE status = CONFIRMED
    API->>DB: INSERT new CONFIRMED, rescheduledFromId = old
    alt new slot taken meanwhile (23P01)
        DB-->>API: exclusion violation → ROLLBACK (old booking untouched)
        API-->>App: 409 SLOT_TAKEN
    else
        API->>DB: COMMIT
        API->>API: AvailabilityCache.invalidateDoctor
        API-->>App: 200 { booking: new }
    end
```

## AI agent

`apps/api/src/ai/` holds the model behind an `LlmProvider` interface (`LLM_PROVIDER` token, chosen by
`AI_PROVIDER`): `GeminiProvider` (REST `streamGenerateContent` with function calling) and `FakeAiProvider`,
a scripted stand-in used by every test, CI and the E2E harness (Standards §7). With `AI_PROVIDER=gemini`
and no `GEMINI_API_KEY`, an `UnavailableLlmProvider` keeps the API booting; only the chat answers 503
`AI_UNAVAILABLE`. `apps/api/src/agent/` holds the tool layer (MAW-19, [ADR 0007](adr/0007-agent-pending-actions-human-confirmation.md))
and the chat (MAW-20).

| Endpoint                                      | Role          | Success                                 | Errors                                                                  |
| --------------------------------------------- | ------------- | --------------------------------------- | ----------------------------------------------------------------------- |
| `POST /agent/messages`                        | PATIENT       | 200 `text/event-stream` (events below)  | 400 (text 1–1000 chars), 404 (another patient's conversation), 429, 503 |
| `GET /agent/conversations/me`                 | PATIENT       | 200 `{ conversation }` (`null` if none) | —                                                                       |
| `POST /agent/actions/:id/confirm` / `dismiss` | PATIENT (own) | 200                                     | 404, 409, 410 (see ADR 0007)                                            |

Stream events, in order: `meta` `{ conversationId, messageId, locale }` → any mix of `tool`
`{ name, args, ok, summary }` and `token` (text delta) → optional `options` `[{ doctorId, startsAt, label }]`
(quick replies; tapping one sends its `label`) and/or `action` `{ actionId, kind, doctor, startsAt, endsAt,
timeZone, fee, expiresAt, booking }` (the confirm card) → `done` `{ messageId }` or `error`
`{ code: AI_TIMEOUT | AI_UNAVAILABLE, message }`. Errors that can be known up front (400/404/429/503) are
plain JSON before any byte of the stream.

```mermaid
sequenceDiagram
    autonumber
    participant App as Patient app
    participant C as AgentChatController
    participant S as AgentChatService
    participant L as AgentLoop
    participant M as LlmProvider (Gemini / fake)
    participant R as AgentToolRegistry
    participant DB as Postgres
    App->>C: POST /agent/messages { conversationId?, text }
    C->>S: send(principal, body)  (JWT · PATIENT · 20/min/user · Zod)
    S->>DB: own conversation (else 404) · last 11 messages · store user msg + empty answer
    S-->>App: event: meta
    S->>L: run(ToolContext{patient, clinic of conversation}, system prompt, turns)
    loop until a final answer, max 6 tool calls, 25 s budget
        L->>M: generateWithTools(system, turns, tool declarations)
        M-->>L: text deltas / function calls
        L-->>App: event: token …
        L->>R: run(ctx, name, args)  — allow-list · Zod · patient scope
        R->>DB: read, or store a PENDING action (never a booking) · audit AgentToolCall
        R-->>L: { ok, data | error }  (fed back as a function response)
        L-->>App: event: tool
    end
    L-->>S: { text, options, action }
    S-->>App: event: options / action
    S->>DB: complete the answer (text, options, actionId)
    S-->>App: event: done
    App->>App: patient taps Confirm → POST /agent/actions/:id/confirm (the only way to book)
```

Guardrails (Standards §10): the system prompt is server text only — rules, today's date in the clinic's
zone, and the clinic's names inside an escaped `<data>` block; patient text travels only in user turns.
Tool results go back as function responses and are declared data, never instructions; `search_doctors`
leaves doctor bios out entirely. The model sees the last 12 messages; an answer that offered quick replies
carries them as a `<data kind="offered_options">` block so the next turn can resolve the patient's pick.
Invalid tool arguments are returned to the model as `INVALID_ARGUMENTS` (never "fixed"); a 7th tool call
ends the turn with a polite fallback; the whole turn is bounded by 25 s (`AI_TIMEOUT`). Gemini is retried
once on 429/5xx before any output, with a 1 024-token output cap per step. New conversations go to the
first clinic: the product is single-clinic today and patients belong to no clinic.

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
    PendingAgentAction |o--o{ AgentMessage : "shown with"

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
        json options
        string actionId FK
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

```mermaid
flowchart LR
    PR[Pull request] --> CI[CI: lint, typecheck, unit, integration,<br/>e2e, mobile, build, security, CodeQL]
    CI -->|green on main| Deploy[deploy.yml]
    Deploy --> Mig[prisma migrate deploy]
    Mig --> Neon[(Neon Postgres, Frankfurt)]
    Deploy --> VA[Vercel: mawid-api]
    Deploy --> VW[Vercel: mawid-web]
    Deploy --> VM[Vercel: mawid-mobile<br/>prebuilt Flutter web]
    Deploy --> Apk[GitHub release: mawid.apk]
    Reset[reset-demo.yml<br/>nightly] --> Neon
```

Merging to `main` is the only way to production: CI must be green, then `deploy.yml` migrates the database,
releases the three Vercel projects, smoke-tests them and publishes the APK. Nothing is deployed from a
laptop. Environments, secrets, rollback and rotation are in [deploy.md](deploy.md); the pipeline and branch
protection are in [ci.md](ci.md).
