-- AlterTable
ALTER TABLE "ActivityIdea" ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION,
ADD COLUMN     "mapQuery" TEXT;

-- The map now also finds places when the destination is written its own way
-- ("Washington D.C."), so look up again what it missed.
UPDATE "Activity" SET "mapQuery" = NULL WHERE "latitude" IS NULL AND "mapQuery" IS NOT NULL;
UPDATE "Booking" SET "mapQuery" = NULL WHERE "latitude" IS NULL AND "mapQuery" IS NOT NULL;
