-- Keep the patient name per phone booking (MAW-31). Additive and nullable, so it is safe to run
-- against live data without a lock-heavy rewrite.
ALTER TABLE "Booking" ADD COLUMN "patientName" TEXT;

-- Existing PHONE bookings take the name their phone patient currently has (the best we know).
UPDATE "Booking" b
SET "patientName" = u."fullName"
FROM "User" u
WHERE b."patientId" = u."id" AND b."source" = 'PHONE';
