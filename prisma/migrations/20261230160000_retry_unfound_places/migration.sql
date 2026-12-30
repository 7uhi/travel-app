-- The map now also finds landmarks by name, so look up again what it missed.
UPDATE "Activity" SET "mapQuery" = NULL WHERE "latitude" IS NULL AND "mapQuery" IS NOT NULL;
UPDATE "Booking" SET "mapQuery" = NULL WHERE "latitude" IS NULL AND "mapQuery" IS NOT NULL;
