-- Integrity rules Prisma cannot express. Every constraint here is covered by
-- test/database/constraints.int-spec.ts.

-- btree_gist lets a GiST index combine plain equality ("doctorId" WITH =) with range overlap.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Double-booking protection (Engineering Standards §10).
--
-- The race it prevents: two patients (or the app and the AI agent) ask for the same slot at the
-- same moment. Both requests read "slot free", both insert, and the doctor ends up with two
-- visits at once. Checking availability in application code cannot stop this without serialising
-- every booking; this constraint makes the database reject the second insert atomically, whatever
-- the isolation level. The API maps the violation (SQLSTATE 23P01) to 409 SLOT_TAKEN.
--
-- The range is half-open '[)', so a visit ending at 16:30 and one starting at 16:30 do not
-- overlap. Only CONFIRMED bookings hold a slot: cancelled, attended, no-show and completed rows
-- stay as history without blocking anything.
ALTER TABLE "Booking"
  ADD CONSTRAINT booking_no_overlap
  EXCLUDE USING gist ("doctorId" WITH =, tstzrange("startsAt", "endsAt", '[)') WITH &&)
  WHERE (status = 'CONFIRMED');

ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_time_range_check" CHECK ("endsAt" > "startsAt");

-- A cancelled booking must say when it was cancelled; any other status must not.
ALTER TABLE "Booking"
  ADD CONSTRAINT "Booking_cancelledAt_check"
  CHECK ((status = 'CANCELLED') = ("cancelledAt" IS NOT NULL));

ALTER TABLE "TimeOff"
  ADD CONSTRAINT "TimeOff_time_range_check" CHECK ("endsAt" > "startsAt");

ALTER TABLE "WorkingHours"
  ADD CONSTRAINT "WorkingHours_weekday_check" CHECK ("weekday" BETWEEN 0 AND 6),
  ADD CONSTRAINT "WorkingHours_minute_range_check"
    CHECK ("startMinute" >= 0 AND "startMinute" < "endMinute" AND "endMinute" <= 1440);

ALTER TABLE "Doctor"
  ADD CONSTRAINT "Doctor_feeEgp_check" CHECK ("feeEgp" > 0),
  ADD CONSTRAINT "Doctor_visitMinutes_check" CHECK ("visitMinutes" > 0),
  ADD CONSTRAINT "Doctor_rating_check"
    CHECK ("ratingAvg" BETWEEN 0 AND 5 AND "ratingCount" >= 0);

-- Emails are stored lower-cased so the unique index on "email" is case-insensitive: without
-- this, Youssef@x.com and youssef@x.com could be two accounts (account confusion / takeover).
ALTER TABLE "User"
  ADD CONSTRAINT "User_email_lowercase_check" CHECK ("email" = lower("email"));

-- Staff and doctors belong to a clinic; patients never do.
ALTER TABLE "User"
  ADD CONSTRAINT "User_clinic_role_check"
  CHECK (("role" = 'PATIENT') = ("clinicId" IS NULL));
