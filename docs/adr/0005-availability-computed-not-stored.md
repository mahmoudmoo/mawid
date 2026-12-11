# 0005. Availability is computed, not stored

Status: Accepted

The issue (MAW-13) named this record `0004-…`, but that number was already taken by the Google
sign-in ADR, so this one is 0005.

## Context

The app's day picker, the dashboard calendar and the AI agent all ask the same question: "when is
this doctor free?". The answer depends on four things that change independently: the weekly working
hours, time off, confirmed bookings and the doctor's visit length. It is read in the clinic's time
zone, `Africa/Cairo`, which observes DST again since 2023, so the same 16:00 is 14:00Z in winter and
13:00Z in summer.

Two common designs:

1. **Pre-generated slot rows** (`Slot(doctorId, startsAt, status)`) created ahead of time by a job
   and flipped to "taken" by bookings.
2. **Computed slots**: store only the rules (hours, time off, bookings) and derive the slots on
   each request.

## Decision

Slots are **computed** by a pure engine (`apps/api/src/availability/availability.engine.ts`):

- Inputs: clinic time zone, weekly hours, time off, CONFIRMED bookings, `visitMinutes` and `now`
  (an injected `Clock`). No I/O and no global clock inside, so every rule is a table-driven unit
  test, including Egypt's 2026 DST nights.
- Slots step by `visitMinutes` from the start of each working range on the clinic wall clock;
  time off and anything starting before `now + 30 min` are left out; overlapping bookings are
  returned with `available: false` so clients can cross them out. Wall times skipped by a
  spring-forward do not produce a slot; a visit is always exactly `visitMinutes` long.
- The repository loads the inputs of any number of doctors in three queries over the window the
  requested days can touch.
- A 30-second, per-instance, in-memory cache per doctor and day absorbs bursts. Writes in the same
  instance (hours, time off, doctor edits, and bookings from MAW-14) invalidate the doctor.
- The database stays the authority for double booking: the `booking_no_overlap` exclusion
  constraint rejects a second confirmed booking even if a stale "free" slot was shown.

## Consequences

Good:

- **One source of truth.** Changing hours, visit length or time off changes availability
  immediately; there is no backfill job, no drift between rules and rows, and nothing to repair
  when a job fails or runs twice.
- **DST and visit-length changes are free**: slots are recomputed with the offset in force on each
  day, instead of rows generated with last month's assumptions.
- **No storage growth**: no rows per doctor × day × slot to generate, index and purge.
- **Testable**: the engine is pure, so rules are verified without a database.

Bad / accepted costs:

- **CPU on every uncached read.** Measured locally: 5 doctors × 30 days (~2,600 slots) in ~12 ms,
  under the 50 ms budget. Ordinary days cost two `Intl` offset lookups; only transition days fall
  back to per-slot conversion.
- **Cache is per instance.** On serverless, another instance may serve a result up to 30 s old.
  This only affects display; booking is re-checked by the database.
- **Range queries are bounded** (≤ 30 days per request, ≤ 20 search results) so a single request
  cannot ask for unbounded work.

## Alternatives considered

- **Pre-generated slot rows**: simple reads and an easy "taken" flag, but every rule change needs
  a regeneration that must handle existing bookings, DST and failed runs; storage grows with
  doctors × days; and the rows still need the same overlap rules to be generated correctly.
- **Shared cache (Redis)**: would make invalidation cross-instance, but adds infrastructure and a
  paid service for a 20 ms computation. Revisit if traffic grows.
- **Computing in SQL** (`generate_series` over hours): fast, but DST handling and the rules would
  live in SQL that is harder to unit-test and to share with the agent's tool layer.
