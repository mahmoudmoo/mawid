-- Demo mode (MAW-25). Additive and backward compatible: a flag with a default, no backfill.
-- Marks the three one-tap demo logins (patient, doctor, admin) so the API can restrict them.
ALTER TABLE "User" ADD COLUMN "isDemo" BOOLEAN NOT NULL DEFAULT false;

-- Databases seeded before this migration already hold the three demo logins; flag them so demo
-- mode works without waiting for the first nightly reset. The addresses are the fictional
-- `.example` ones from prisma/seed/demo-data.ts and cannot be registered by a real person.
UPDATE "User" SET "isDemo" = true
WHERE "email" IN ('admin@smilecare.example', 'ahmed.samir@smilecare.example', 'youssef.ali@mawid.example');
