# 0006. Double booking is prevented by an exclusion constraint, plus idempotency and a re-check

Status: Accepted

The issue (MAW-14) named this record `0005-…`, but that number was already taken by the availability
ADR (MAW-13), so this one is 0006.

## Context

Booking is the one write in Mawid that must never be wrong. Three ways it goes wrong in practice:

1. **The race.** Two patients — or a patient and the AI agent — tap Confirm on the same slot within
   milliseconds. Both requests read "free", both insert, and the doctor has two visits at 16:00.
2. **The retry.** The app's request reaches the server, the booking is created, but the response is
   lost on a flaky mobile connection. The app retries and the patient now holds two slots.
3. **The stale screen.** The patient opened the time grid 10 minutes ago; since then the slot was
   taken, the doctor added time off, or the slot moved inside the 30-minute lead time.

The API runs as serverless functions (several instances, no shared memory), so an in-process lock or
an in-memory "reserved" set cannot coordinate requests.

## Decision

Three layers, each covering what the others cannot:

1. **Exclusion constraint (correctness).** `booking_no_overlap` (MAW-4):
   `EXCLUDE USING gist ("doctorId" WITH =, tstzrange("startsAt","endsAt",'[)') WITH &&) WHERE (status = 'CONFIRMED')`.
   Postgres checks it atomically on insert and update, at any isolation level, so of two overlapping
   CONFIRMED rows only one can ever commit. The loser's SQLSTATE `23P01` is mapped to
   **409 `SLOT_TAKEN`** by `mapPrismaError`. This layer alone makes double booking impossible; the
   others only improve the experience.
2. **Re-check (precise errors).** Before inserting, `AvailabilityService.slotStatus` reloads the
   doctor's hours, time off and confirmed bookings for that day from the database (never the 30-second
   cache) and runs the same pure engine as the day picker. The time must be an actual slot:
   `OUTSIDE_WORKING_HOURS` (422) for closed days, time off and off-grid times, `BOOKING_TOO_SOON` (422)
   inside the lead time, `SLOT_TAKEN` (409) when already booked. One definition of "a slot" means the
   app can never show a slot the API refuses, or the reverse.
3. **Idempotency key (exactly once).** `POST /bookings` requires an `Idempotency-Key` header (UUID).
   It is stored on the booking with `UNIQUE (patientId, idempotencyKey)`. The same key with the same
   `doctorId` + `startsAt` returns the original booking with 201; with a different body it is
   **409 `IDEMPOTENCY_MISMATCH`**, so a client bug cannot silently get someone else's result. If two
   copies of one request race, the insert that loses (unique or exclusion violation) re-reads the key
   and answers as a replay. Keys live 24 hours: an older key is released (set to `NULL`) on its next use.

**Reschedule** is one interactive transaction: cancel the old booking (only `WHERE status = 'CONFIRMED'`)
and insert the new one with `rescheduledFromId`. If the new slot was taken in the meantime the insert
fails on the constraint and the transaction rolls back — the original booking is untouched. Cancelling
first lets a visit move into a slot overlapping its own old time.

Conditional updates (`WHERE status = …`) make cancel and attendance marks safe against concurrent taps
without row locks.

## Evidence

`apps/api/test/bookings/bookings.int-spec.ts`, against a real Postgres 16 (Testcontainers):

- **Race:** 10 patients fire `POST /bookings` for the same doctor and time concurrently → exactly one
  201 and nine 409 `SLOT_TAKEN`, and exactly one CONFIRMED row.
- Three concurrent copies of one request (same key) → three 201s with one booking id, one row.
- Replay with the same key returns the same booking id; a different body → 409 `IDEMPOTENCY_MISMATCH`.
- Reschedule into a taken slot → 409 and the original booking is still CONFIRMED; the repository-level
  test drives the transaction straight into the constraint (the state reached when another patient
  books between re-check and insert) and checks the rollback.

## Consequences

- Good: correctness does not depend on application code, isolation level or the number of instances;
  the agent (MAW-19) and phone bookings get the same guarantee for free.
- Good: clients get specific, retry-friendly errors, and retries are safe by default.
- Bad: the re-check costs three small queries per booking. Acceptable — bookings are rare compared
  with availability reads, which stay cached.
- Bad: a key reused after 24 h is only released when it is next used, so old keys stay on old rows.
  Harmless (they are unique per patient and never read otherwise).

## Alternatives considered

- **`SELECT … FOR UPDATE` / advisory locks** around check-then-insert: works, but every future write
  path (agent, phone, reschedule, time-off moves) must remember to take the lock; one forgotten path
  reintroduces the bug. A constraint cannot be forgotten.
- **`SERIALIZABLE` transactions:** correct but turns conflicts into generic serialization failures that
  need retry loops, and is easy to lose when someone adds a query outside the transaction.
- **Pre-generated slot rows with a unique "taken" flag:** rejected in ADR 0005 (rules change, DST).
- **A separate `IdempotencyKey` table with stored responses:** more general, but bookings are the only
  idempotent endpoint and the booking row already is the response.
